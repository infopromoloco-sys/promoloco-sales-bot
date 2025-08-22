// index.js
// Entry point for the Promoloco sales tracking Discord bot.

import 'dotenv/config';
import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder } from 'discord.js';
import cron from 'node-cron';
import { parseSaleMessage } from './parser.js';
import {
  upsertSale,
  getTodayTopN,
  getTotalRevenueForDate,
  getLocalDateKey,
  cleanup,
} from './salesStore.js';

// Load environment variables
const {
  DISCORD_TOKEN: token,
  GUILD_ID: guildId,
  SALES_CHANNEL_ID: salesChannelId,
  TZ: timezone = 'America/Toronto',
} = process.env;

if (!token || !guildId || !salesChannelId) {
  console.error('Missing required environment variables. Ensure DISCORD_TOKEN, GUILD_ID, and SALES_CHANNEL_ID are set.');
  process.exit(1);
}

// Create a new Discord client with the necessary intents
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

// Helper to format revenue numbers with French-Canadian grouping and a trailing dollar sign.
function formatRevenue(value) {
  const formatted = new Intl.NumberFormat('fr-CA', {
    style: 'decimal',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
  // Remove any narrow no‑break space before the currency symbol and append '$'
  return `${formatted}$`;
}

// Register slash command and schedule the daily leaderboard once the bot is ready
client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);

  // Register the /top3 slash command for this guild
  try {
    // Ensure application data is available
    if (!client.application?.id) {
      await client.application?.fetch();
    }
    const appId = client.application?.id;
    const command = new SlashCommandBuilder()
      .setName('top3')
      .setDescription('Affiche immédiatement le TOP 3 des vendeurs du jour');
    const rest = new REST({ version: '10' }).setToken(token);
    await rest.put(Routes.applicationGuildCommands(appId, guildId), { body: [command.toJSON()] });
    console.log(`Slash command /top3 registered for guild ${guildId}`);
  } catch (err) {
    console.error('Failed to register slash command:', err);
  }

  // Schedule the daily cron job at 21:00 (9 PM) in the specified timezone
  cron.schedule(
    '0 21 * * *',
    async () => {
      try {
        console.log('Executing daily top 3 cron job');
        // Clean up old data before posting
        await cleanup();
        const todayKey = getLocalDateKey(Date.now(), timezone);
        const topEntries = await getTodayTopN(3);
        // Fetch the channel to post to
        const channel = await client.channels.fetch(salesChannelId);
        if (!channel || !channel.isTextBased()) {
          console.error('Configured sales channel is not text-based or could not be fetched');
          return;
        }
        if (topEntries.length === 0) {
          await channel.send('Aucune donnée de ventes aujourd\'hui.');
          console.log('No sales data today; sent fallback message');
          return;
        }
        // Build leaderboard message
        const lines = [];
        lines.push('LE TOP 3 MVP (Meilleur Vendeur Promoloco) DE LA JOURNÉE !!');
        const medals = ['🥇', '🥈', '🥉'];
        topEntries.forEach((entry, idx) => {
          const medal = medals[idx] || '';
          const pos = idx + 1;
          const revenue = formatRevenue(entry.revenue);
          const trophy = idx === 0 ? ' 🏆' : '';
          lines.push(`${medal} #${pos} <@${entry.userId}> — ${entry.sales} ventes — (${revenue})${trophy}`);
        });
        // Calculate and format total revenue across all best user entries
        const total = await getTotalRevenueForDate(todayKey);
        const formattedTotal = formatRevenue(total);
        lines.push(`Chiffre d’affaires total Promoloco de la journée: ${formattedTotal} ++🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥`);
        lines.push('FAITES DU BRUIT DANS LE CHAT POUR NOS MVP 🍾🥳');
        const message = lines.join('\n');
        await channel.send(message);
        console.log('Daily leaderboard posted');
      } catch (err) {
        console.error('Error while executing daily cron job:', err);
      }
    },
    { timezone }
  );
});

// Listen for new messages to capture sales entries
client.on('messageCreate', async (message) => {
  try {
    // Ignore bots and DMs
    if (message.author?.bot) return;
    if (message.channelId !== salesChannelId) return;
    const result = parseSaleMessage(message.content);
    if (result) {
      console.log(`Detected sales message from ${message.author.id}: ${result.sales} sales, ${result.revenue} revenue`);
      await upsertSale(message.author.id, result.sales, result.revenue, message.createdTimestamp);
    }
  } catch (err) {
    console.error('Error processing messageCreate:', err);
  }
});

// Listen for message edits to update sales entries if needed
client.on('messageUpdate', async (oldMessage, newMessage) => {
  try {
    const msg = newMessage.partial ? await newMessage.fetch() : newMessage;
    if (msg.author?.bot) return;
    if (msg.channelId !== salesChannelId) return;
    const result = parseSaleMessage(msg.content);
    if (result) {
      console.log(`Detected edited sales message from ${msg.author.id}: ${result.sales} sales, ${result.revenue} revenue`);
      await upsertSale(msg.author.id, result.sales, result.revenue, msg.editedTimestamp || msg.createdTimestamp);
    }
  } catch (err) {
    console.error('Error processing messageUpdate:', err);
  }
});

// Respond to the /top3 slash command
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName !== 'top3') return;
  try {
    await interaction.deferReply();
    const todayKey = getLocalDateKey(Date.now(), timezone);
    const topEntries = await getTodayTopN(3);
    if (topEntries.length === 0) {
      await interaction.editReply('Aucune donnée de ventes aujourd\'hui.');
      return;
    }
    const lines = [];
    lines.push('LE TOP 3 MVP (Meilleur Vendeur Promoloco) DE LA JOURNÉE !!');
    const medals = ['🥇', '🥈', '🥉'];
    topEntries.forEach((entry, idx) => {
      const medal = medals[idx] || '';
      const pos = idx + 1;
      const revenue = formatRevenue(entry.revenue);
      const trophy = idx === 0 ? ' 🏆' : '';
      lines.push(`${medal} #${pos} <@${entry.userId}> — ${entry.sales} ventes — (${revenue})${trophy}`);
    });
    const total = await getTotalRevenueForDate(todayKey);
    const formattedTotal = formatRevenue(total);
    lines.push(`Chiffre d’affaires total Promoloco de la journée: ${formattedTotal} ++🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥`);
    lines.push('FAITES DU BRUIT DANS LE CHAT POUR NOS MVP 🍾🥳');
    await interaction.editReply(lines.join('\n'));
  } catch (err) {
    console.error('Error executing /top3 command:', err);
    await interaction.editReply('Une erreur est survenue lors de la génération du classement.');
  }
});

// Log in to Discord
client.login(token);