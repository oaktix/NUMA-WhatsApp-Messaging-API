=== Numa WhatsApp Gateway ===
Contributors: numa
Tags: whatsapp, messaging, notifications, woocommerce, webhooks
Requires at least: 6.0
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 1.1.0
License: MIT

Send and receive WhatsApp messages from WordPress and WooCommerce using your own self-hosted Numa server.

== Installation ==
1. Download `numa-whatsapp.zip` from your Numa dashboard (`/docs#wordpress`).
2. In WordPress Admin, go to **Plugins -> Add New -> Upload Plugin** and upload `numa-whatsapp.zip`.
3. Activate the plugin and go to **Settings -> Numa WhatsApp**.
4. Enter the URL of your own Numa dashboard, your API Key (`numa_live_...`), and Sender ID (UUID).
5. Click **Test connection**.
6. To receive messages, add the webhook URL shown in the plugin to your Numa dashboard, then save the signing secret in the plugin. Unsigned webhooks are rejected.

== Developer Usage ==
Call `numa_send_whatsapp('+12025550123', 'Hello from WordPress!')` anywhere in your theme or custom plugin.
Listen for incoming WhatsApp messages via the `numa_whatsapp_webhook_received` WordPress action hook.
