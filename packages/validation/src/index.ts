import { z } from 'zod';

export const phoneE164Schema = z
  .string()
  .trim()
  .refine(
    (v) => /^\+?[1-9]\d{6,14}$/.test(v) || /^[\d-]+@(s\.whatsapp\.net|g\.us|lid)$/.test(v),
    'Recipient must be a valid international phone number or WhatsApp JID',
  );

export const sendOutboundMessageSchema = z
  .object({
    sender_id: z.string().uuid('sender_id must be a valid UUID'),
    /** Optional for replies, which go to the chat of the quoted message. */
    to: phoneE164Schema.optional(),
    type: z.enum(['text', 'image', 'document', 'video', 'audio', 'location', 'contact']),
    text: z.string().max(4096, 'text exceeds 4096 characters').optional(),
    media_url: z.string().url('media_url must be a valid URL').optional(),
    caption: z.string().max(1024).optional(),
    mime_type: z.string().max(128).optional(),
    file_name: z.string().max(255).optional(),
    voice: z.boolean().optional(),
    location: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        name: z.string().trim().min(1).max(200).optional(),
        address: z.string().trim().min(1).max(500).optional(),
      })
      .optional(),
    contact: z
      .object({
        name: z.string().trim().min(1).max(200),
        phone_number: z
          .string()
          .trim()
          .regex(/^\+?[1-9]\d{6,14}$/, 'contact.phone_number must include the country code'),
      })
      .optional(),
    reply_to_message_id: z.string().uuid('reply_to_message_id must be a valid UUID').optional(),
    idempotency_key: z.string().min(1).max(128).optional(),
    metadata: z.record(z.unknown()).optional(),
  })
  .superRefine((val, ctx) => {
    const require = (missing: boolean, path: string, message: string) => {
      if (missing) ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [path] });
    };
    require(!val.to && !val.reply_to_message_id, 'to', 'to is required');
    require(val.type === 'location' && !val.location, 'location', 'location is required when type is "location"');
    require(val.type === 'contact' && !val.contact, 'contact', 'contact is required when type is "contact"');
    if (val.type === 'text' && (!val.text || val.text.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'text is required when type is "text"',
        path: ['text'],
      });
    }
    if (!['text', 'location', 'contact'].includes(val.type) && !val.media_url) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'media_url is required for media messages',
        path: ['media_url'],
      });
    }
    if (val.voice && val.type !== 'audio') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'voice can only be used when type is "audio"',
        path: ['voice'],
      });
    }
  });

export type SendOutboundMessageInput = z.infer<typeof sendOutboundMessageSchema>;

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|^[\d#*]\uFE0F?\u20E3$/u;

export const reactionEmojiSchema = z
  .string()
  .max(64)
  .refine(
    (v) => EMOJI.test(v) && [...new Intl.Segmenter().segment(v)].length === 1,
    'emoji must be a single emoji',
  );

export const mediaUploadSchema = z.object({
  file_name: z.string().min(1, 'file_name is required').max(255),
  mime_type: z
    .string()
    .max(128)
    .regex(/^[\w.+-]+\/[\w.+-]+(\s*;\s*[\w-]+=[\w."+-]+)*$/, 'mime_type is not valid'),
  file_size: z
    .number()
    .int()
    .positive()
    .max(50 * 1024 * 1024, 'Files can be up to 50 MB'),
});

export const editMessageSchema = z.object({ text: z.string().trim().min(1).max(4096) });

export const apiKeyChangesSchema = z.object({
  sender_ids: z.array(z.string().uuid()).optional(),
  rate_limit_per_minute: z.number().int().min(1).max(6000).nullable().optional(),
  allowed_ips: z.array(z.string().trim().min(1).max(50)).max(50).optional(),
});

export const createSenderSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export const createApiKeySchema = z.object({
  application_id: z.string().uuid(),
  sender_ids: z.array(z.string().uuid()).default([]),
});

export const webhookEventsList = [
  'message.queued',
  'message.processing',
  'message.sent',
  'message.delivered',
  'message.read',
  'message.failed',
  'message.received',
  'message.reaction',
  'sender.connected',
  'sender.disconnected',
] as const;

export const createWebhookEndpointSchema = z.object({
  application_id: z.string().uuid(),
  url: z.string().url(),
  subscribed_events: z.array(z.enum(webhookEventsList)).min(1),
});
