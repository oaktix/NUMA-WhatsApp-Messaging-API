import type { ConnectionStatus, MessageType } from '@numa/shared';

export interface PairingChallenge {
  senderId: string;
  method: 'qr' | 'pairing_code';
  value: string;
  expiresAt?: string;
}

export interface OutboundMessageResult {
  externalMessageId: string;
  accepted: boolean;
  timestamp: string;
}

export interface IncomingMessageEvent {
  senderId: string;
  externalMessageId: string;
  fromMe?: boolean;
  /** Raw WhatsApp chat JID (`...@s.whatsapp.net`, `...@lid` or `...@g.us`). */
  from: string;
  isGroup: boolean;
  /**
   * E.164 number of the other person: the contact in a direct chat, or the author of an inbound
   * group message. Undefined when WhatsApp does not reveal it. Never the linked line's own number
   * on inbound messages.
   */
  phoneNumber?: string;
  /** Raw ID of the author of an inbound group message, needed to react to it. */
  participantJid?: string;
  /** Privacy ID (`...@lid`) of the same person as `phoneNumber`, when known. */
  lid?: string;
  chatName?: string;
  participantName?: string;
  messageType: MessageType;
  text?: string;
  media?: {
    type: 'image' | 'video' | 'audio' | 'document';
    mimeType: string;
    fileName?: string;
    caption?: string;
    fileSize?: number;
    buffer: Buffer;
  };
  location?: LocationPayload;
  /** People shared as contact cards. A card can be missing a phone number. */
  contacts?: Array<{ name: string; phoneNumber?: string }>;
  receivedAt: string;
  raw?: unknown;
}

export interface ConnectionUpdateEvent {
  senderId: string;
  status: ConnectionStatus;
  phoneNumber?: string;
  error?: string;
  qr?: string;
  timestamp: string;
}

export interface MediaPayload {
  type: 'image' | 'document' | 'video' | 'audio';
  urlOrBuffer: string | Buffer;
  mimetype?: string;
  caption?: string;
  fileName?: string;
  /** Send audio as a voice note. Needs an Ogg Opus buffer; other audio is sent normally. */
  voice?: boolean;
}

/** A message being replied to. */
export interface QuotedMessage {
  externalMessageId: string;
  fromMe: boolean;
  /** Author of the quoted message, when it was not sent from this number. */
  participant?: string;
  text: string;
}

export interface LocationPayload {
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
}

export interface ContactPayload {
  name: string;
  phoneNumber: string;
}

export interface GroupSummary {
  id: string;
  name: string;
  participants: number;
}

export type ReceiptStatus = 'delivered' | 'read' | 'failed';

/** WhatsApp's confirmation for a message sent from the linked number. */
export interface ReceiptEvent {
  senderId: string;
  externalMessageId: string;
  status: ReceiptStatus;
  error?: string;
}

export interface ReactionEvent {
  senderId: string;
  /** The message that was reacted to. */
  externalMessageId: string;
  /** null when the reaction was removed. */
  emoji: string | null;
  fromMe: boolean;
  /** Identifies the person within the chat: "me", "contact", or a group member's ID. */
  reactor: string;
  phoneNumber?: string;
  lid?: string;
  name?: string;
}

export interface ReactionTarget {
  chatId: string;
  externalMessageId: string;
  fromMe: boolean;
  /** Author of the message, for group messages from other people. */
  participant?: string;
}

export type IncomingMessageHandler = (event: IncomingMessageEvent) => void | Promise<void>;
export type ReceiptHandler = (event: ReceiptEvent) => void | Promise<void>;
export type ReactionHandler = (event: ReactionEvent) => void | Promise<void>;
export type ConnectionUpdateHandler = (event: ConnectionUpdateEvent) => void | Promise<void>;

export interface WhatsAppProvider {
  createSession(senderId: string): Promise<void>;
  restoreSession(senderId: string): Promise<void>;
  disconnectSession(senderId: string): Promise<void>;
  getConnectionStatus(senderId: string): ConnectionStatus;
  sendTextMessage(senderId: string, to: string, text: string, quoted?: QuotedMessage): Promise<OutboundMessageResult>;
  sendMediaMessage(senderId: string, to: string, media: MediaPayload, quoted?: QuotedMessage): Promise<OutboundMessageResult>;
  sendLocation(senderId: string, to: string, location: LocationPayload, quoted?: QuotedMessage): Promise<OutboundMessageResult>;
  sendContact(senderId: string, to: string, contact: ContactPayload, quoted?: QuotedMessage): Promise<OutboundMessageResult>;
  /** Replaces the text of a message sent from this number. */
  editMessage(senderId: string, chatId: string, externalMessageId: string, text: string): Promise<void>;
  /** Deletes a message sent from this number, for everyone in the chat. */
  deleteMessage(senderId: string, chatId: string, externalMessageId: string): Promise<void>;
  listGroups(senderId: string): Promise<GroupSummary[]>;
  /** Returns a code to type into WhatsApp instead of scanning a QR code. */
  requestPairingCode(senderId: string, phoneNumber: string): Promise<string>;
  sendReaction(senderId: string, target: ReactionTarget, emoji: string | null): Promise<void>;
  getPairingChallenge(senderId: string, phoneNumber?: string): Promise<PairingChallenge | null>;
  onIncomingMessage(handler: IncomingMessageHandler): void;
  onReceipt(handler: ReceiptHandler): void;
  onReaction(handler: ReactionHandler): void;
  onConnectionUpdate(handler: ConnectionUpdateHandler): void;
}
