/** An app may read its own uploads and media received by the senders its key can use. */
export function canAccessMediaPath(
  path: string,
  app: { applicationId: string; permittedSenderIds: string[] },
): boolean {
  const parts = path.split('/');
  if (parts.length !== 3 || parts.some((part) => !part || part === '.' || part === '..')) {
    return false;
  }
  const [direction, ownerId] = parts;
  if (direction === 'outbound') return ownerId === app.applicationId;
  if (direction === 'inbound') return app.permittedSenderIds.includes(ownerId);
  return false;
}
