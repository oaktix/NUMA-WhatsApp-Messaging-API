const id = (name: string, description: string) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string', format: 'uuid' },
});
const query = (name: string, description: string, schema: object) => ({
  name,
  in: 'query',
  description,
  schema,
});
const json = (schema: object, example?: object) => ({
  required: true,
  content: { 'application/json': { schema, ...(example ? { example } : {}) } },
});
const ok = (description: string) => ({ description });
const errors = (...codes: number[]) => {
  const all: Record<number, string> = {
    400: 'The request is not valid.',
    401: 'The API key is missing, wrong or revoked.',
    403: 'The key cannot use this number, or was used from an address that is not allowed.',
    404: 'Not found.',
    409: 'Not possible right now, for example because the number is disconnected.',
    429: 'The key reached its limit. Wait for the seconds in the Retry-After header.',
  };
  return Object.fromEntries(
    codes.map((code) => [
      code,
      {
        description: all[code],
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
    ]),
  );
};

const messageId = id('id', 'Numa message ID');
const senderId = id('id', 'Sender ID');

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'NUMA WhatsApp Messaging API',
    version: '1.1.1',
    description: 'Send and receive WhatsApp messages from your own number.',
  },
  servers: [{ url: '/api/v1' }],
  security: [{ apiKey: [] }],
  tags: [{ name: 'Messages' }, { name: 'Media' }, { name: 'Numbers' }, { name: 'Server' }],
  paths: {
    '/messages': {
      post: {
        tags: ['Messages'],
        summary: 'Send a message',
        requestBody: json(
          { $ref: '#/components/schemas/SendMessage' },
          { sender_id: '9f8c2a10-4b3e-4e1a-9a11-112233445566', to: '+12025550123', type: 'text', text: 'Hello!' },
        ),
        responses: {
          202: ok('Queued for sending.'),
          200: ok('Already accepted earlier with the same idempotency_key.'),
          ...errors(400, 401, 403, 404, 409, 429),
        },
      },
      get: {
        tags: ['Messages'],
        summary: 'List sent and received messages, newest first',
        parameters: [
          query('limit', 'How many to return', { type: 'integer', minimum: 1, maximum: 100, default: 50 }),
          query('offset', 'How many to skip', { type: 'integer', minimum: 0, default: 0 }),
          query('direction', 'Only sent or only received', { type: 'string', enum: ['inbound', 'outbound'] }),
          query('sender_id', 'Only this number', { type: 'string', format: 'uuid' }),
        ],
        responses: { 200: ok('Messages.'), ...errors(400, 401, 403) },
      },
    },
    '/messages/{id}': {
      parameters: [messageId],
      get: {
        tags: ['Messages'],
        summary: 'Get one message and its status',
        responses: { 200: ok('The message.'), ...errors(401, 403, 404) },
      },
      patch: {
        tags: ['Messages'],
        summary: 'Edit a text message sent in the last 15 minutes',
        requestBody: json({
          type: 'object',
          required: ['text'],
          properties: { text: { type: 'string', maxLength: 4096 } },
        }),
        responses: { 200: ok('Edited.'), ...errors(400, 401, 403, 404, 409, 429) },
      },
      delete: {
        tags: ['Messages'],
        summary: 'Delete a message sent in the last 60 hours, for everyone',
        responses: { 200: ok('Deleted.'), ...errors(401, 403, 404, 409, 429) },
      },
    },
    '/messages/{id}/reaction': {
      parameters: [messageId],
      post: {
        tags: ['Messages'],
        summary: 'React with an emoji',
        requestBody: json({
          type: 'object',
          required: ['emoji'],
          properties: { emoji: { type: 'string', example: '👍' } },
        }),
        responses: { 200: ok('Reacted.'), ...errors(400, 401, 403, 404, 409, 429) },
      },
      delete: {
        tags: ['Messages'],
        summary: 'Remove your reaction',
        responses: { 200: ok('Removed.'), ...errors(401, 403, 404, 409, 429) },
      },
    },
    '/media/upload-url': {
      post: {
        tags: ['Media'],
        summary: 'Start an upload of up to 50 MB',
        description: 'Returns where and how to upload the file. See the user guide for the steps.',
        requestBody: json({
          type: 'object',
          required: ['file_name', 'mime_type', 'file_size'],
          properties: {
            file_name: { type: 'string' },
            mime_type: { type: 'string', example: 'image/png' },
            file_size: { type: 'integer', description: 'Size in bytes', maximum: 52428800 },
          },
        }),
        responses: { 201: ok('Upload instructions.'), ...errors(400, 401, 403) },
      },
    },
    '/media': {
      post: {
        tags: ['Media'],
        summary: 'Upload a small file',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file'],
                properties: {
                  file: { type: 'string', format: 'binary' },
                  voice: { type: 'string', enum: ['true'], description: 'Set for voice notes' },
                },
              },
            },
          },
        },
        responses: { 201: ok('Uploaded. Send the returned url as media_url.'), ...errors(400, 401, 403) },
      },
      get: {
        tags: ['Media'],
        summary: 'Get a new link to a stored file',
        parameters: [{ ...query('path', 'Path returned by an upload or a message', { type: 'string' }), required: true }],
        responses: { 200: ok('A link.'), ...errors(400, 401, 403, 404) },
      },
    },
    '/senders': {
      get: {
        tags: ['Numbers'],
        summary: 'List the numbers this key can use',
        responses: { 200: ok('Numbers.'), ...errors(401, 403) },
      },
    },
    '/senders/{id}': {
      parameters: [senderId],
      get: {
        tags: ['Numbers'],
        summary: 'Get one number and its connection status',
        responses: { 200: ok('The number.'), ...errors(401, 403, 404) },
      },
    },
    '/senders/{id}/groups': {
      parameters: [senderId],
      get: {
        tags: ['Numbers'],
        summary: 'List the groups a number is in',
        responses: { 200: ok('Groups with their IDs.'), ...errors(401, 403, 409) },
      },
    },
    '/health': {
      get: {
        tags: ['Server'],
        summary: 'Check that the API is up',
        security: [],
        responses: { 200: ok('The API is up.') },
      },
    },
  },
  components: {
    securitySchemes: {
      apiKey: { type: 'http', scheme: 'bearer', description: 'An API key from the dashboard (numa_live_...)' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: { type: 'string', example: 'invalid_payload' },
          message: { type: 'string' },
        },
      },
      SendMessage: {
        type: 'object',
        required: ['sender_id', 'type'],
        properties: {
          sender_id: { type: 'string', format: 'uuid', description: 'Your number' },
          to: {
            type: 'string',
            description: 'Phone number with country code, or a chat or group ID. Optional for replies.',
          },
          type: { type: 'string', enum: ['text', 'image', 'video', 'audio', 'document', 'location', 'contact'] },
          text: { type: 'string', maxLength: 4096, description: 'For type text' },
          media_url: { type: 'string', format: 'uri', description: 'For image, video, audio and document' },
          caption: { type: 'string', maxLength: 1024 },
          mime_type: { type: 'string' },
          file_name: { type: 'string', maxLength: 255 },
          voice: { type: 'boolean', description: 'Send Ogg Opus audio as a voice note' },
          location: {
            type: 'object',
            description: 'For type location',
            required: ['latitude', 'longitude'],
            properties: {
              latitude: { type: 'number', minimum: -90, maximum: 90 },
              longitude: { type: 'number', minimum: -180, maximum: 180 },
              name: { type: 'string' },
              address: { type: 'string' },
            },
          },
          contact: {
            type: 'object',
            description: 'For type contact',
            required: ['name', 'phone_number'],
            properties: { name: { type: 'string' }, phone_number: { type: 'string', example: '+12025550188' } },
          },
          reply_to_message_id: { type: 'string', format: 'uuid', description: 'Numa ID of the message to quote' },
          idempotency_key: { type: 'string', maxLength: 128, description: 'Prevents sending twice when you retry' },
          metadata: { type: 'object', description: 'Your own data, stored with the message' },
        },
      },
    },
  },
};
