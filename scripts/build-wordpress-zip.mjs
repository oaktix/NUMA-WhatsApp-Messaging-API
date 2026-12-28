// Packs integrations/wordpress/numa-whatsapp into the zip offered on the dashboard's docs page.
// Run with --check to fail when the committed zip is out of date.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'integrations', 'wordpress', 'numa-whatsapp');
const output = join(root, 'apps', 'dashboard', 'public', 'downloads', 'numa-whatsapp.zip');

// Fixed date and no compression, so the same source always gives an identical file.
const DOS_DATE = (2026 - 1980) * 512 + 1 * 32 + 1;

const localParts = [];
const centralParts = [];
let offset = 0;

for (const file of readdirSync(source).sort()) {
  const name = Buffer.from(`numa-whatsapp/${file}`);
  const data = Buffer.from(readFileSync(join(source, file), 'utf8').replace(/\r\n/g, '\n'));
  const checksum = crc32(data);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(DOS_DATE, 12);
  local.writeUInt32LE(checksum, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  localParts.push(local, name, data);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(DOS_DATE, 14);
  central.writeUInt32LE(checksum, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(offset, 42);
  centralParts.push(central, name);

  offset += local.length + name.length + data.length;
}

const centralDirectory = Buffer.concat(centralParts);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(centralParts.length / 2, 8);
end.writeUInt16LE(centralParts.length / 2, 10);
end.writeUInt32LE(centralDirectory.length, 12);
end.writeUInt32LE(offset, 16);

const zip = Buffer.concat([...localParts, centralDirectory, end]);

if (process.argv.includes('--check')) {
  if (!readFileSync(output).equals(zip)) {
    console.error('numa-whatsapp.zip is out of date. Run: pnpm build:wordpress');
    process.exit(1);
  }
  console.log('numa-whatsapp.zip is up to date.');
} else {
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, zip);
  console.log(`Wrote ${output}`);
}
