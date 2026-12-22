/*
 * Local-only demo backend for the Telegram Web K clone.
 * Every MTProto API call is answered here, in the browser. No network is used.
 */
import deferredPromise, {CancellablePromise} from '@helpers/cancellablePromise';
import makeError from '@helpers/makeError';
import Countries from '@/countries';

const SELF_ID = 1000001;
const ANNA_ID = 2000001;
const DMITRY_ID = 2000002;
const MARIA_ID = 2000003;
const PAVEL_ID = 2000004;
const BOT_ID = 2000005;
const GROUP_ID = 3000001;
const SUPERGROUP_ID = 3000002;
const NEWS_ID = 3000003;
const NOTES_ID = 3000004;

const SELF_PEER = SELF_ID;
const ANNA_PEER = ANNA_ID;
const DMITRY_PEER = DMITRY_ID;
const MARIA_PEER = MARIA_ID;
const PAVEL_PEER = PAVEL_ID;
const BOT_PEER = BOT_ID;
const GROUP_PEER = -GROUP_ID;
const SUPERGROUP_PEER = -SUPERGROUP_ID;
const NEWS_PEER = -NEWS_ID;
const NOTES_PEER = -NOTES_ID;

const STORAGE_KEY = 'tg-webk-local-demo-v1';
const STARS_INITIAL = 999999;

const now = () => Math.floor(Date.now() / 1000);

type StoredMessage = {
  id: number;
  peerId: number;
  fromId: number;
  text: string;
  date: number;
  out?: boolean;
  entities?: any[];
  replyTo?: number;
  views?: number;
  post?: boolean;
};

type DemoState = {
  stars: number;
  pts: number;
  seq: number;
  qts: number;
  date: number;
  nextId: Record<string, number>;
  channelPts: Record<string, number>;
  extraMessages: StoredMessage[];
  readInbox: Record<string, number>;
  readOutbox: Record<string, number>;
  self: {first_name: string; last_name: string; username: string; about: string; phone: string};
  phone?: string;
};

function defaultState(): DemoState {
  return {
    stars: STARS_INITIAL,
    pts: 100,
    seq: 1,
    qts: 0,
    date: now(),
    nextId: {},
    channelPts: {},
    extraMessages: [],
    readInbox: {},
    readOutbox: {},
    self: {first_name: 'Local', last_name: 'User', username: 'local_user', about: 'Локальная копия Telegram Web K. Все данные хранятся только в этом браузере.', phone: ''}
  };
}

let state: DemoState = defaultState();
try {
  const raw = localStorage.getItem(STORAGE_KEY);
  if(raw) state = Object.assign(defaultState(), JSON.parse(raw));
} catch(e) {}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch(e) {}
}

export function getLocalStarsBalance() {
  return state.stars;
}

export function setLocalStarsBalance(value: number) {
  state.stars = Math.max(0, Math.floor(value));
  saveState();
}

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------

function user(id: number, first_name: string, last_name: string, username: string, extra: any = {}): any {
  return {
    _: 'user',
    pFlags: Object.assign({contact: false}, extra.pFlags || {}),
    id,
    access_hash: String(1000 + id),
    first_name,
    last_name,
    username,
    phone: extra.phone,
    photo: {_: 'userProfilePhotoEmpty'},
    status: extra.status || {_: 'userStatusOffline', was_online: now() - 3600},
    ...extra
  };
}

const users: Record<number, any> = {
  [SELF_ID]: user(SELF_ID, state.self.first_name, state.self.last_name, state.self.username, {
    pFlags: {self: true},
    phone: state.self.phone || state.phone || '79000000000',
    status: {_: 'userStatusOnline', expires: now() + 300}
  }),
  [ANNA_ID]: user(ANNA_ID, 'Анна', 'Смирнова', 'anna_smirnova', {
    pFlags: {contact: true, mutual_contact: true},
    status: {_: 'userStatusOnline', expires: now() + 300}
  }),
  [DMITRY_ID]: user(DMITRY_ID, 'Дмитрий', 'Петров', 'dpetrov', {
    pFlags: {contact: true, mutual_contact: true},
    status: {_: 'userStatusRecently'}
  }),
  [MARIA_ID]: user(MARIA_ID, 'Мария', 'Иванова', 'masha_i', {
    pFlags: {contact: true},
    status: {_: 'userStatusLastWeek'}
  }),
  [PAVEL_ID]: user(PAVEL_ID, 'Павел', 'Дуров', 'durov', {
    pFlags: {verified: true, contact: false},
    status: {_: 'userStatusRecently'}
  }),
  [BOT_ID]: user(BOT_ID, 'Local Bot', '', 'local_demo_bot', {
    pFlags: {bot: true},
    status: {_: 'userStatusOnline', expires: now() + 300}
  })
};

function channel(id: number, title: string, username: string, pFlags: any, participants_count: number, about = ''): any {
  return {
    _: 'channel',
    pFlags,
    id,
    access_hash: String(2000 + id),
    title,
    username,
    photo: {_: 'chatPhotoEmpty'},
    date: now() - 86400 * 30,
    participants_count,
    default_banned_rights: {_: 'chatBannedRights', pFlags: {}, until_date: 0},
    about
  };
}

const chats: Record<number, any> = {
  [GROUP_ID]: {
    _: 'chat',
    pFlags: {creator: true},
    id: GROUP_ID,
    title: 'Команда разработки',
    photo: {_: 'chatPhotoEmpty'},
    participants_count: 5,
    date: now() - 86400 * 10,
    version: 1,
    default_banned_rights: {_: 'chatBannedRights', pFlags: {}, until_date: 0}
  },
  [SUPERGROUP_ID]: channel(SUPERGROUP_ID, 'Telegram Web K — обсуждение', 'twebk_chat', {megagroup: true, creator: true}, 128),
  [NEWS_ID]: channel(NEWS_ID, 'Telegram News', 'telegram', {broadcast: true, verified: true, creator: false}, 1234567),
  [NOTES_ID]: channel(NOTES_ID, 'Локальные заметки', 'local_notes', {broadcast: true, creator: true}, 1)
};

function isChannelPeer(peerId: number) {
  const chat = chats[-peerId];
  return chat && chat._ === 'channel';
}

function isBroadcast(peerId: number) {
  const chat = chats[-peerId];
  return chat && chat._ === 'channel' && chat.pFlags.broadcast;
}

function outputPeer(peerId: number): any {
  if(peerId > 0) return {_: 'peerUser', user_id: peerId};
  const chat = chats[-peerId];
  if(chat && chat._ === 'channel') return {_: 'peerChannel', channel_id: -peerId};
  return {_: 'peerChat', chat_id: -peerId};
}

function inputPeer(peerId: number): any {
  if(peerId === SELF_PEER) return {_: 'inputPeerSelf'};
  if(peerId > 0) return {_: 'inputPeerUser', user_id: peerId, access_hash: users[peerId]?.access_hash || '0'};
  const chat = chats[-peerId];
  if(chat && chat._ === 'channel') return {_: 'inputPeerChannel', channel_id: -peerId, access_hash: chat.access_hash};
  return {_: 'inputPeerChat', chat_id: -peerId};
}

function resolveInputPeer(input: any): number {
  if(!input) return 0;
  if(input._ === 'inputPeerSelf') return SELF_PEER;
  if(input.user_id !== undefined) return +input.user_id;
  if(input.channel_id !== undefined) return -(+input.channel_id);
  if(input.chat_id !== undefined) return -(+input.chat_id);
  return 0;
}

function peerTitle(peerId: number): string {
  if(peerId > 0) {
    const u = users[peerId];
    return u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : 'Unknown';
  }
  return chats[-peerId]?.title || 'Unknown';
}

// Seed messages. ids are per-peer, ascending.
const seedMessages: StoredMessage[] = [];
function seed(peerId: number, rows: Array<[number, string, number, boolean?]>) {
  for(const [fromId, text, minutesAgo, out] of rows) {
    seedMessages.push({
      id: seedMessages.filter((m) => m.peerId === peerId).length + 1,
      peerId,
      fromId,
      text,
      date: now() - minutesAgo * 60,
      out: !!out,
      views: isBroadcast(peerId) ? Math.floor(Math.random() * 50000) + 1000 : undefined,
      post: isBroadcast(peerId) || undefined
    });
  }
}

seed(ANNA_PEER, [
  [ANNA_ID, 'Привет! Видел новый Telegram Web K?', 180],
  [SELF_PEER, 'Да, выглядит почти как настоящий 😄', 178, true],
  [ANNA_ID, 'Теперь он работает полностью локально, без серверов.', 175],
  [ANNA_ID, 'И звёзд тут целых 999 999 ⭐', 174],
  [SELF_PEER, 'Отлично, как раз то, что нужно.', 170, true],
  [ANNA_ID, 'Попробуй отправить сообщение — я отвечу!', 2]
]);
seed(DMITRY_PEER, [
  [DMITRY_ID, 'Скинь, пожалуйста, ссылку на репозиторий.', 60 * 26],
  [SELF_PEER, 'github.com/loyldg/mytelegram-webk', 60 * 25, true],
  [DMITRY_ID, 'Спасибо! Посмотрю вечером.', 60 * 24]
]);
seed(MARIA_PEER, [
  [MARIA_ID, 'Встречаемся завтра в 10:00?', 60 * 50],
  [SELF_PEER, 'Да, всё в силе.', 60 * 49, true],
  [MARIA_ID, 'Отлично, до встречи!', 60 * 48]
]);
seed(PAVEL_PEER, [
  [PAVEL_ID, 'Welcome to the local Telegram Web K demo.', 60 * 24 * 3],
  [PAVEL_ID, 'Everything here runs in your browser. No data leaves your device.', 60 * 24 * 3 + 1]
]);
seed(BOT_PEER, [
  [BOT_ID, 'Я локальный бот. Напиши мне что-нибудь — я отвечу.', 60 * 5],
  [SELF_PEER, '/start', 60 * 4, true],
  [BOT_ID, 'Бот запущен. Все команды обрабатываются локально.', 60 * 4]
]);
seed(GROUP_PEER, [
  [ANNA_ID, 'Всем привет! Обсуждаем новый интерфейс.', 60 * 8],
  [DMITRY_ID, 'Выглядит здорово. Особенно тёмная тема.', 60 * 7],
  [SELF_PEER, 'Согласен, папки чатов тоже удобные.', 60 * 6, true],
  [MARIA_ID, 'А звёзды можно дарить?', 60 * 5],
  [ANNA_ID, 'Да, баланс 999 999 ⭐', 30]
]);
seed(SUPERGROUP_PEER, [
  [DMITRY_ID, 'Добро пожаловать в обсуждение Telegram Web K!', 60 * 24],
  [MARIA_ID, 'Где можно скачать исходники?', 60 * 20],
  [ANNA_ID, 'Ссылка в закреплённом сообщении.', 60 * 19],
  [SELF_PEER, 'Спасибо, разобрался.', 60 * 18, true],
  [DMITRY_ID, 'Пишите, если найдёте баги.', 45]
]);
seed(NEWS_PEER, [
  [NEWS_ID, 'Telegram Web K обновлён: новый дизайн, папки и улучшенные настройки.', 60 * 30],
  [NEWS_ID, 'Теперь клиент можно запустить полностью локально — без подключения к серверам Telegram.', 60 * 12],
  [NEWS_ID, 'Баланс звёзд в этой демо-версии: 999 999 ⭐', 5]
]);
seed(NOTES_PEER, [
  [SELF_PEER, 'Это локальные заметки. Сообщения сохраняются в браузере.', 60 * 24 * 2, true],
  [SELF_PEER, 'Можно использовать как избранное.', 60 * 24, true]
]);
seed(SELF_PEER, [
  [SELF_PEER, 'Добро пожаловать в локальный Telegram Web K!', 60 * 24 * 2, true],
  [SELF_PEER, 'Все чаты, настройки и звёзды работают офлайн.', 60 * 24, true],
  [SELF_PEER, 'Баланс: 999 999 ⭐', 60, true]
]);

function allMessages(): StoredMessage[] {
  return seedMessages.concat(state.extraMessages);
}

function messagesForPeer(peerId: number): StoredMessage[] {
  return allMessages().filter((m) => m.peerId === peerId).sort((a, b) => a.id - b.id);
}

function nextMessageId(peerId: number): number {
  const key = String(peerId);
  const existing = messagesForPeer(peerId);
  const max = existing.length ? existing[existing.length - 1].id : 0;
  const next = Math.max(state.nextId[key] || 0, max) + 1;
  state.nextId[key] = next;
  return next;
}

function toApiMessage(m: StoredMessage): any {
  const peerId = m.peerId;
  const out = !!m.out;
  const msg: any = {
    _: 'message',
    pFlags: {out: out || undefined, post: m.post || undefined},
    id: m.id,
    from_id: outputPeer(m.fromId),
    peer_id: outputPeer(peerId),
    date: m.date,
    message: m.text,
    entities: m.entities || [],
    views: m.views,
    replies: undefined
  };
  if(peerId === SELF_PEER) {
    msg.saved_peer_id = outputPeer(m.fromId === SELF_PEER ? SELF_PEER : m.fromId);
  }
  if(m.replyTo) {
    msg.reply_to = {_: 'messageReplyHeader', reply_to_msg_id: m.replyTo};
  }
  return msg;
}

function topMessage(peerId: number): StoredMessage | undefined {
  const list = messagesForPeer(peerId);
  return list[list.length - 1];
}

function dialogForPeer(peerId: number, pinned = false): any {
  const top = topMessage(peerId);
  const topId = top ? top.id : 0;
  const unread = state.readInbox[String(peerId)] !== undefined ?
    Math.max(0, messagesForPeer(peerId).filter((m) => !m.out && m.id > state.readInbox[String(peerId)]).length) :
    (peerId === ANNA_PEER ? 1 : peerId === NEWS_PEER ? 2 : peerId === GROUP_PEER ? 1 : 0);
  const readInbox = state.readInbox[String(peerId)] ?? Math.max(0, topId - unread);
  const readOutbox = state.readOutbox[String(peerId)] ?? topId;
  return {
    _: 'dialog',
    pFlags: {pinned: pinned || undefined},
    peer: outputPeer(peerId),
    top_message: topId,
    read_inbox_max_id: readInbox,
    read_outbox_max_id: readOutbox,
    unread_count: unread,
    unread_mentions_count: 0,
    unread_reactions_count: 0,
    unread_poll_votes_count: 0,
    notify_settings: {_: 'peerNotifySettings', pFlags: {}, show_previews: true, silent: false, mute_until: 0},
    folder_id: 0,
    pts: isChannelPeer(peerId) ? channelPts(peerId) : undefined
  };
}

function channelPts(peerId: number): number {
  const key = String(-peerId);
  if(!state.channelPts[key]) {
    state.channelPts[key] = 100 + messagesForPeer(peerId).length;
  }
  return state.channelPts[key];
}

function bumpChannelPts(peerId: number) {
  const key = String(-peerId);
  state.channelPts[key] = channelPts(peerId) + 1;
  return state.channelPts[key];
}

const dialogOrder = [ANNA_PEER, NEWS_PEER, GROUP_PEER, SELF_PEER, SUPERGROUP_PEER, DMITRY_PEER, MARIA_PEER, BOT_PEER, PAVEL_PEER, NOTES_PEER];
const pinnedPeers = new Set([NEWS_PEER, ANNA_PEER]);

function collectPeers(peerIds: number[]) {
  const us: any[] = [];
  const cs: any[] = [];
  const seenU = new Set<number>();
  const seenC = new Set<number>();
  for(const peerId of peerIds) {
    if(peerId > 0) {
      if(users[peerId] && !seenU.has(peerId)) {
        us.push(users[peerId]);
        seenU.add(peerId);
      }
    } else {
      const chat = chats[-peerId];
      if(chat && !seenC.has(-peerId)) {
        cs.push(chat);
        seenC.add(-peerId);
      }
    }
  }
  return {users: us, chats: cs};
}

function emptyUpdates(): any {
  return {_: 'updates', updates: [], users: [], chats: [], date: now(), seq: state.seq};
}

function affected(ptsCount = 0): any {
  return {_: 'messages.affectedMessages', pts: state.pts, pts_count: ptsCount};
}

function affectedHistory(): any {
  return {_: 'messages.affectedHistory', pts: state.pts, pts_count: 0, offset: 0};
}

function notifySettings(): any {
  return {_: 'peerNotifySettings', pFlags: {}, show_previews: true, silent: false, mute_until: 0};
}

function peerSettings(): any {
  return {_: 'peerSettings', pFlags: {add_contact: true, share_contact: true}};
}

function starsStatus(): any {
  return {
    _: 'payments.starsStatus',
    pFlags: {},
    balance: {_: 'starsAmount', amount: state.stars, nanos: 0},
    history: [],
    subscriptions: [],
    chats: [],
    users: []
  };
}

function config(): any {
  return {
    _: 'config',
    pFlags: {},
    date: now(),
    expires: now() + 3600,
    test_mode: false,
    this_dc: 2,
    dc_options: [],
    dc_txt_domain_name: 'tapv3.stel.com',
    chat_size_max: 200,
    megagroup_size_max: 200000,
    forwarded_count_max: 100,
    online_update_period_ms: 210000,
    offline_blur_timeout_ms: 5000,
    offline_idle_timeout_ms: 30000,
    online_cloud_timeout_ms: 300000,
    notify_cloud_delay_ms: 30000,
    notify_default_delay_ms: 1500,
    push_chat_period_ms: 60000,
    push_chat_limit: 2,
    edit_time_limit: 172800,
    revoke_time_limit: 172800,
    revoke_pm_time_limit: 172800,
    rating_e_decay: 2419200,
    stickers_recent_limit: 200,
    channels_read_media_period: 604800,
    call_receive_timeout_ms: 20000,
    call_ring_timeout_ms: 90000,
    call_connect_timeout_ms: 30000,
    call_packet_timeout_ms: 10000,
    me_url_prefix: 'https://t.me/',
    caption_length_max: 1024,
    message_length_max: 4096,
    webfile_dc_id: 4,
    suggested_lang_code: 'ru',
    lang_pack_version: 1,
    base_lang_pack_version: 1,
    reactions_default: {_: 'reactionEmoji', emoticon: '👍'}
  };
}

function appConfig(): any {
  return {
    _: 'help.appConfig',
    hash: 1,
    config: {
      dialog_filters_enabled: true,
      dialog_filters_tooltip: false,
      autoarchive_setting_available: true,
      authorization_autoconfirm_period: 3600,
      chatlists_joined_limit_default: 10,
      chatlists_joined_limit_premium: 20,
      chatlist_invites_limit_default: 10,
      chatlist_invites_limit_premium: 20,
      chatlist_update_period: 60,
      reactions_uniq_max: 3,
      premium_purchase_blocked: false,
      stars_purchase_blocked: false,
      stars_gifts_enabled: true,
      channels_limit_default: 500,
      channels_limit_premium: 1000,
      saved_gifs_limit_default: 200,
      saved_gifs_limit_premium: 400,
      stickers_faved_limit_default: 5,
      stickers_faved_limit_premium: 10,
      dialog_filters_limit_default: 10,
      dialog_filters_limit_premium: 20,
      dialog_filters_chats_limit_default: 100,
      dialog_filters_chats_limit_premium: 200,
      dialogs_pinned_limit_default: 5,
      dialogs_pinned_limit_premium: 10,
      dialogs_folder_pinned_limit_default: 5,
      dialogs_folder_pinned_limit_premium: 10,
      channels_public_limit_default: 10,
      channels_public_limit_premium: 20,
      caption_length_limit_default: 1024,
      caption_length_limit_premium: 2048,
      upload_max_fileparts_default: 4000,
      upload_max_fileparts_premium: 8000,
      about_length_limit_default: 70,
      about_length_limit_premium: 140,
      reactions_user_max_default: 1,
      reactions_user_max_premium: 3,
      reactions_in_chat_max: 3,
      topics_pinned_limit: 5,
      premium_promo_order: ['stories', 'double_limits', 'more_upload', 'faster_download', 'wallpapers'],
      stories_posting: 'enabled',
      stories_stealth_cooldown_period: 3600,
      stories_stealth_future_period: 1500,
      stories_stealth_past_period: 300,
      story_viewers_expire_period: 86400,
      giveaway_add_peers_max: 10,
      giveaway_boosts_per_premium: 4,
      giveaway_countries_max: 10,
      giveaway_period_max: 604800,
      boosts_per_sent_gift: 3,
      stargifts_convert_period_max: 7776000,
      stargifts_message_length_max: 255,
      stars_paid_post_amount_max: 10000,
      stars_paid_reaction_amount_max: 2500,
      stars_usd_sell_rate_x1000: 1300,
      stars_spend_topup_invoice_disabled: false,
      ton_usd_rate: 3,
      ton_topup_url: 'https://fragment.com/',
      wallet_available: false,
      speech_to_text: 'disabled',
      news_feed: 'disabled',
      web_widgets_disabled: true,
      pending_suggestions: [],
      ignore_restriction_reasons: ['sensitive'],
      need_age_video_verification: false,
      settings_display_passkeys: false,
      poll_answers_max: 10,
      poll_close_period_max: 600,
      poll_countries_max: 10,
      todo_items_max: 30,
      todo_item_length_max: 64,
      rich_message_posting: 'disabled',
      translations_auto_enabled: 'disabled',
      translations_manual_enabled: 'disabled',
      aicompose_tone_examples_num: 0,
      aicompose_tone_prompt_length_max: 256,
      aicompose_tone_title_length_max: 32,
      aicompose_tone_saved_limit_default: 3,
      aicompose_tone_saved_limit_premium: 10,
      community_peers_limit: 100,
      community_bot_peers_limit: 10
    }
  };
}

function userFull(peerId: number): any {
  const u = users[peerId] || users[SELF_ID];
  return {
    _: 'users.userFull',
    full_user: {
      _: 'userFull',
      pFlags: {can_pin_message: true, display_gifts_button: true, phone_calls_available: false, video_calls_available: false},
      id: u.id,
      about: peerId === SELF_PEER ? state.self.about : (u.username === 'durov' ? 'Founder of Telegram. Local demo profile.' : 'Локальный демо-профиль.'),
      settings: peerSettings(),
      notify_settings: notifySettings(),
      common_chats_count: peerId === SELF_PEER ? 0 : 1,
      stargifts_count: 0,
      stars_rating: undefined
    },
    chats: [],
    users: [u]
  };
}

function chatFull(chatId: number): any {
  const chat = chats[chatId];
  if(!chat) throw makeError('CHAT_INVALID');
  if(chat._ === 'chat') {
    const participants = [SELF_ID, ANNA_ID, DMITRY_ID, MARIA_ID, PAVEL_ID].map((id, i) => ({
      _: i === 0 ? 'chatParticipantCreator' : 'chatParticipant',
      user_id: id,
      inviter_id: SELF_ID,
      date: now() - 86400
    }));
    return {
      _: 'messages.chatFull',
      full_chat: {
        _: 'chatFull',
        pFlags: {can_set_username: true},
        id: chatId,
        about: 'Локальная группа для демонстрации.',
        participants: {_: 'chatParticipants', chat_id: chatId, participants, version: 1},
        notify_settings: notifySettings(),
        exported_invite: {_: 'chatInviteExported', pFlags: {}, link: 'https://t.me/+localdemo', date: now(), admin_id: SELF_ID, usage_limit: 0, usage: 0},
        bot_info: [],
        available_reactions: {_: 'chatReactionsAll', pFlags: {}}
      },
      chats: [chat],
      users: participants.map((p) => users[p.user_id]).filter(Boolean)
    };
  }
  return {
    _: 'messages.chatFull',
    full_chat: {
      _: 'channelFull',
      pFlags: {can_view_participants: true, can_set_username: true, can_delete_channel: true, stargifts_available: true},
      id: chatId,
      about: chat.pFlags.broadcast ? 'Локальный канал. Посты сохраняются в браузере.' : 'Локальная супергруппа.',
      participants_count: chat.participants_count,
      admins_count: 1,
      kicked_count: 0,
      banned_count: 0,
      online_count: chat.pFlags.broadcast ? undefined : 3,
      read_inbox_max_id: topMessage(-chatId)?.id || 0,
      read_outbox_max_id: topMessage(-chatId)?.id || 0,
      unread_count: 0,
      chat_photo: {_: 'photoEmpty', id: '0'},
      notify_settings: notifySettings(),
      exported_invite: {_: 'chatInviteExported', pFlags: {}, link: 'https://t.me/' + (chat.username || 'localdemo'), date: now(), admin_id: SELF_ID, usage_limit: 0, usage: 0},
      bot_info: [],
      pinned_msg_id: undefined,
      available_min_id: 0,
      folder_id: 0,
      linked_chat_id: undefined,
      stats_dc: undefined,
      call: undefined,
      ttl_period: undefined,
      pending_join_requests_count: 0,
      available_reactions: {_: 'chatReactionsAll', pFlags: {}}
    },
    chats: [chat],
    users: [users[SELF_ID]]
  };
}

function filters(): any[] {
  const mk = (id: number, title: string, pFlags: any) => ({
    _: 'dialogFilter',
    pFlags: Object.assign({exclude_archived: true}, pFlags),
    id,
    title: {_: 'textWithEntities', text: title, entities: []},
    pinned_peers: [],
    include_peers: [],
    exclude_peers: []
  });
  return [
    mk(2, 'Личные', {contacts: true, non_contacts: true}),
    mk(3, 'Группы', {groups: true}),
    mk(4, 'Каналы', {broadcasts: true}),
    mk(5, 'Непрочитанные', {exclude_read: true})
  ];
}

function dialogMatchesFolder(peerId: number, folderId: number): boolean {
  if(folderId === 0) return true;
  if(folderId === 1) return false;
  const top = topMessage(peerId);
  const unread = dialogForPeer(peerId).unread_count;
  switch(folderId) {
    case 2: return peerId > 0 && peerId !== BOT_PEER;
    case 3: return peerId < 0 && !isBroadcast(peerId);
    case 4: return isBroadcast(peerId);
    case 5: return unread > 0;
    default: return true;
  }
}

function getDialogs(folderId: number, limit = 100): any {
  const peers = dialogOrder.filter((p) => dialogMatchesFolder(p, folderId));
  const pinned = peers.filter((p) => pinnedPeers.has(p));
  const rest = peers.filter((p) => !pinnedPeers.has(p));
  const ordered = pinned.concat(rest);
  const dialogs = ordered.slice(0, limit).map((p) => dialogForPeer(p, pinnedPeers.has(p)));
  const topMessages = ordered.slice(0, limit).map((p) => topMessage(p)).filter(Boolean).map(toApiMessage);
  const {users: us, chats: cs} = collectPeers(ordered);
  return {
    _: 'messages.dialogsSlice',
    count: ordered.length,
    dialogs,
    messages: topMessages,
    chats: cs,
    users: us
  };
}

function getHistory(peerId: number, offsetId: number, addOffset: number, limit: number): any {
  let list = messagesForPeer(peerId).slice().reverse(); // newest first
  const total = list.length;
  if(offsetId) {
    const idx = list.findIndex((m) => m.id === offsetId);
    if(idx >= 0) list = list.slice(idx + 1);
  }
  if(addOffset) {
    if(addOffset < 0) {
      list = list.slice(Math.max(0, list.length + addOffset));
    } else {
      list = list.slice(addOffset);
    }
  }
  list = list.slice(0, limit);
  const {users: us, chats: cs} = collectPeers([peerId, ...list.map((m) => m.fromId)]);
  const messages = list.map(toApiMessage);
  if(isChannelPeer(peerId)) {
    return {
      _: 'messages.channelMessages',
      pFlags: {},
      pts: channelPts(peerId),
      count: total,
      messages,
      topics: [],
      chats: cs,
      users: us
    };
  }
  return {
    _: 'messages.messagesSlice',
    pFlags: {},
    count: total,
    messages,
    topics: [],
    chats: cs,
    users: us
  };
}

function searchMessages(peerIds: number[], query: string, limit: number): any {
  const q = query.toLowerCase();
  const found: StoredMessage[] = [];
  for(const peerId of peerIds) {
    for(const m of messagesForPeer(peerId)) {
      if(m.text.toLowerCase().includes(q)) found.push(m);
    }
  }
  found.sort((a, b) => b.date - a.date);
  const slice = found.slice(0, limit);
  const {users: us, chats: cs} = collectPeers(slice.map((m) => m.peerId).concat(slice.map((m) => m.fromId)));
  return {
    _: 'messages.messagesSlice',
    pFlags: {},
    count: found.length,
    messages: slice.map(toApiMessage),
    topics: [],
    chats: cs,
    users: us
  };
}

// ---------------------------------------------------------------------------
// Auto-replies
// ---------------------------------------------------------------------------

const replies = [
  'Принято! Это локальный ответ 🤖',
  'Интересно. Расскажи подробнее?',
  'Хорошо, договорились 👍',
  'Сейчас посмотрю и отвечу.',
  'Отличная идея!',
  'Да, всё работает офлайн.',
  'Спасибо за сообщение!'
];

async function emitUpdate(update: any) {
  try {
    const {default: appManagersManager} = await import('@appManagers/appManagersManager');
    const managersByAccount = appManagersManager.getReadyManagersByAccount();
    const managers = managersByAccount[1];
    if(managers) {
      managers.apiUpdatesManager.processLocalUpdate(update);
    }
  } catch(e) {
    console.warn('[localDemo] emitUpdate failed', e);
  }
}

function scheduleAutoReply(peerId: number, incomingText: string) {
  if(peerId === SELF_PEER || isBroadcast(peerId)) return;
  const fromId = peerId > 0 ? peerId : [ANNA_ID, DMITRY_ID, MARIA_ID][Math.floor(Math.random() * 3)];
  setTimeout(() => {
    if(peerId > 0) {
      emitUpdate({_: 'updateUserTyping', user_id: peerId, action: {_: 'sendMessageTypingAction'}});
    } else if(isChannelPeer(peerId)) {
      emitUpdate({_: 'updateChannelUserTyping', channel_id: -peerId, from_id: outputPeer(fromId), action: {_: 'sendMessageTypingAction'}});
    } else {
      emitUpdate({_: 'updateChatUserTyping', chat_id: -peerId, from_id: outputPeer(fromId), action: {_: 'sendMessageTypingAction'}});
    }
  }, 700);
  setTimeout(() => {
    const id = nextMessageId(peerId);
    let text = replies[Math.floor(Math.random() * replies.length)];
    if(peerId === BOT_PEER) {
      text = incomingText.startsWith('/') ? `Команда ${incomingText} выполнена локально.` : `Вы написали: «${incomingText}». Это локальный бот.`;
    }
    const m: StoredMessage = {id, peerId, fromId, text, date: now(), out: false};
    state.extraMessages.push(m);
    const pts = isChannelPeer(peerId) ? bumpChannelPts(peerId) : ++state.pts;
    state.date = now();
    saveState();
    const update = isChannelPeer(peerId) ?
      {_: 'updateNewChannelMessage', message: toApiMessage(m), pts, pts_count: 1} :
      {_: 'updateNewMessage', message: toApiMessage(m), pts, pts_count: 1};
    emitUpdate(update);
  }, 1800);
}

// ---------------------------------------------------------------------------
// API handler
// ---------------------------------------------------------------------------

export function handleLocalApi(method: string, params: any = {}, options: any = {}): CancellablePromise<any> {
  const deferred = deferredPromise<any>();
  setTimeout(() => {
    try {
      const result = dispatch(method, params || {}, options || {});
      deferred.resolve(result);
    } catch(e) {
      deferred.reject(e);
    }
  }, 0);
  return deferred;
}

function dispatch(method: string, p: any, o: any): any {
  switch(method) {
    // Auth
    case 'auth.sendCode':
      state.phone = p.phone_number;
      state.self.phone = String(p.phone_number || '').replace(/\D/g, '');
      saveState();
      return {
        _: 'auth.sentCode',
        type: {_: 'auth.sentCodeTypeApp', length: 5},
        phone_code_hash: 'local-demo-hash',
        next_type: {_: 'auth.codeTypeSms'},
        timeout: 60
      };
    case 'auth.resendCode':
      return {
        _: 'auth.sentCode',
        type: {_: 'auth.sentCodeTypeSms', length: 5},
        phone_code_hash: 'local-demo-hash',
        next_type: {_: 'auth.codeTypeCall'},
        timeout: 60
      };
    case 'auth.signIn':
    case 'auth.signUp':
      if(p.phone_code && !/^\d{5}$/.test(String(p.phone_code))) {
        throw makeError('PHONE_CODE_INVALID');
      }
      users[SELF_ID].phone = state.self.phone || state.phone || users[SELF_ID].phone;
      return {_: 'auth.authorization', pFlags: {}, user: users[SELF_ID]};
    case 'auth.cancelCode':
    case 'auth.logOut':
      return {_: 'auth.loggedOut', pFlags: {}};
    case 'auth.exportLoginToken':
      return {_: 'auth.loginToken', expires: now() + 60, token: new Uint8Array(0)};
    case 'auth.importLoginToken':
      return {_: 'auth.loginTokenSuccess', authorization: {_: 'auth.authorization', pFlags: {}, user: users[SELF_ID]}};
    case 'auth.checkPassword':
      return {_: 'auth.authorization', pFlags: {}, user: users[SELF_ID]};
    case 'auth.importAuthorization':
    case 'auth.exportAuthorization':
      return {_: 'auth.exportedAuthorization', id: SELF_ID, bytes: new Uint8Array(0)};
    case 'auth.resetAuthorizations':
      return true;

    // Updates
    case 'updates.getState':
      return {_: 'updates.state', pts: state.pts, qts: state.qts, date: state.date, seq: state.seq, unread_count: 0};
    case 'updates.getDifference':
      return {_: 'updates.differenceEmpty', date: now(), seq: state.seq};
    case 'updates.getChannelDifference':
      return {_: 'updates.channelDifferenceEmpty', pFlags: {}, pts: channelPts(-(p.channel_id || p.channel?.channel_id || NEWS_ID)), timeout: 0};

    // Config / help
    case 'help.getConfig':
      return config();
    case 'help.getAppConfig':
      return appConfig();
    case 'help.getNearestDc':
      return {_: 'nearestDc', country: 'RU', this_dc: 2, nearest_dc: 2};
    case 'help.getCountriesList':
      return Countries;
    case 'help.getPeerColors':
    case 'help.getPeerProfileColors':
      return {_: 'help.peerColors', hash: 0, colors: []};
    case 'help.getTimezonesList':
      return {_: 'help.timezonesList', hash: 0, timezones: []};
    case 'help.getSupport':
      return {_: 'help.support', phone_number: '', user: users[SELF_ID]};
    case 'help.getTermsOfServiceUpdate':
      return {_: 'help.termsOfServiceUpdateEmpty', expires: now() + 3600};
    case 'help.getAppUpdate':
      return {_: 'help.noAppUpdate'};
    case 'help.getRecentMeUrls':
      return {_: 'help.recentMeUrls', urls: [], chats: [], users: []};
    case 'help.getDeepLinkInfo':
      return {_: 'help.deepLinkInfoEmpty'};
    case 'help.getPromoData':
      return {_: 'help.promoDataEmpty', expires: now() + 3600};
    case 'help.getPassportConfig':
      return {_: 'help.passportConfigNotModified'};
    case 'help.getCdnConfig':
      return {_: 'cdnConfig', public_keys: []};
    case 'help.getDismissedSuggestions':
      return [];
    case 'help.saveAppLog':
      return true;

    // Lang pack
    case 'langpack.getLangPack':
    case 'langpack.getDifference':
      return {_: 'langPackDifference', lang_code: p.lang_code || 'en', from_version: 0, version: 1, strings: []};
    case 'langpack.getLanguage':
      return {_: 'langPackLanguage', pFlags: {official: true}, name: 'English', native_name: 'English', lang_code: 'en', plural_code: 'en', strings_count: 0, translated_count: 0, translations_url: ''};
    case 'langpack.getLanguages':
      return [{_: 'langPackLanguage', pFlags: {official: true}, name: 'English', native_name: 'English', lang_code: 'en', plural_code: 'en', strings_count: 0, translated_count: 0, translations_url: ''}];
    case 'langpack.getStrings':
      return [];

    // Dialogs
    case 'messages.getDialogs':
      return getDialogs(p.folder_id || 0, p.limit || 100);
    case 'messages.getPinnedDialogs': {
      const folderId = p.folder_id || 0;
      const peers = dialogOrder.filter((x) => pinnedPeers.has(x) && dialogMatchesFolder(x, folderId));
      const {users: us, chats: cs} = collectPeers(peers);
      return {
        _: 'messages.peerDialogs',
        dialogs: peers.map((x) => dialogForPeer(x, true)),
        messages: peers.map((x) => topMessage(x)).filter(Boolean).map(toApiMessage),
        chats: cs,
        users: us,
        state: {_: 'updates.state', pts: state.pts, qts: state.qts, date: state.date, seq: state.seq, unread_count: 0}
      };
    }
    case 'messages.getPeerDialogs': {
      const peers = (p.peers || []).map((x: any) => resolveInputPeer(x.peer || x));
      const {users: us, chats: cs} = collectPeers(peers);
      return {
        _: 'messages.peerDialogs',
        dialogs: peers.map((x: number) => dialogForPeer(x, pinnedPeers.has(x))),
        messages: peers.map((x: number) => topMessage(x)).filter(Boolean).map(toApiMessage),
        chats: cs,
        users: us,
        state: {_: 'updates.state', pts: state.pts, qts: state.qts, date: state.date, seq: state.seq, unread_count: 0}
      };
    }
    case 'messages.getDialogFilters':
      return {_: 'messages.dialogFilters', pFlags: {tags_enabled: true}, filters: filters()};
    case 'messages.getSavedDialogs':
    case 'messages.getPinnedSavedDialogs':
      return {_: 'messages.savedDialogs', dialogs: [], messages: [], chats: [], users: []};
    case 'messages.getForumTopics':
      return {_: 'messages.forumTopics', pFlags: {}, count: 0, topics: [], messages: [], chats: [], users: [], pts: state.pts};

    // History
    case 'messages.getHistory': {
      const peerId = resolveInputPeer(p.peer);
      return getHistory(peerId, p.offset_id || 0, p.add_offset || 0, p.limit || 50);
    }
    case 'messages.getReplies':
    case 'messages.getUnreadMentions':
    case 'messages.getScheduledHistory':
    case 'messages.getScheduledMessages':
      return {_: 'messages.messages', messages: [], topics: [], chats: [], users: []};
    case 'messages.getDiscussionMessage':
      return {_: 'messages.discussionMessage', pFlags: {}, messages: [], unread_count: 0, chats: [], users: []};
    case 'messages.getMessages': {
      const ids = (p.id || []).map((x: any) => x.id || x);
      const peerId = resolveInputPeer(p.peer);
      const list = messagesForPeer(peerId).filter((m) => ids.includes(m.id));
      const {users: us, chats: cs} = collectPeers([peerId, ...list.map((m) => m.fromId)]);
      return {_: 'messages.messages', messages: list.map(toApiMessage), topics: [], chats: cs, users: us};
    }
    case 'channels.getMessages': {
      const peerId = -(p.channel?.channel_id || 0);
      const ids = (p.id || []).map((x: any) => x.id || x);
      const list = messagesForPeer(peerId).filter((m) => ids.includes(m.id));
      const {users: us, chats: cs} = collectPeers([peerId, ...list.map((m) => m.fromId)]);
      return {_: 'messages.channelMessages', pFlags: {}, pts: channelPts(peerId), count: list.length, messages: list.map(toApiMessage), topics: [], chats: cs, users: us};
    }
    case 'messages.search': {
      const peerId = resolveInputPeer(p.peer);
      if(p.filter && p.filter._ !== 'inputMessagesFilterEmpty') {
        return {_: 'messages.messagesSlice', pFlags: {}, count: 0, messages: [], topics: [], chats: [], users: []};
      }
      return searchMessages(peerId ? [peerId] : dialogOrder, p.q || '', p.limit || 50);
    }
    case 'messages.searchGlobal':
      return searchMessages(dialogOrder, p.q || '', p.limit || 50);
    case 'messages.getSearchCounters':
      return (p.filters || []).map((filter: any) => ({_: 'messages.searchCounter', pFlags: {}, filter, count: 0}));
    case 'messages.getSearchResultsCalendar':
      return {_: 'messages.searchResultsCalendar', pFlags: {}, count: 0, min_date: 0, min_msg_id: 0, periods: [], messages: [], chats: [], users: []};
    case 'messages.getSearchResultsPositions':
      return {_: 'messages.searchResultsPositions', count: 0, positions: []};
    case 'messages.getAllDrafts':
      return [];
    case 'messages.getDefaultHistoryTTL':
      return {_: 'defaultHistoryTTL', period: 0};
    case 'messages.getDhConfig':
      return {_: 'messages.dhConfigNotModified', random: new Uint8Array(0)};
    case 'messages.getWebPagePreview':
      return {_: 'messages.webPagePreview', media: {_: 'messageMediaEmpty'}, chats: [], users: []};
    case 'messages.getRichMessage':
      return {_: 'messages.messagesNotModified', count: 0};
    case 'messages.getMessageEditData':
      return {_: 'messages.messageEditData', pFlags: {caption: true}};

    // Sending
    case 'messages.sendMessage': {
      const peerId = resolveInputPeer(p.peer);
      const id = nextMessageId(peerId);
      const date = p.schedule_date || now();
      const m: StoredMessage = {
        id,
        peerId,
        fromId: SELF_PEER,
        text: p.message || '',
        date,
        out: true,
        entities: p.entities,
        replyTo: p.reply_to?.reply_to_msg_id
      };
      state.extraMessages.push(m);
      const pts = isChannelPeer(peerId) ? bumpChannelPts(peerId) : ++state.pts;
      state.date = now();
      saveState();
      if(!p.schedule_date) scheduleAutoReply(peerId, m.text);
      return {
        _: 'updateShortSentMessage',
        pFlags: {out: true},
        id,
        date,
        pts,
        pts_count: 1,
        entities: p.entities || [],
        media: undefined,
        ttl_period: undefined
      };
    }
    case 'messages.sendMedia':
    case 'messages.uploadMedia':
    case 'messages.sendInlineBotResult':
      throw makeError('MEDIA_INVALID');
    case 'messages.setTyping':
      return true;
    case 'messages.saveDraft':
    case 'messages.clearAllDrafts':
      return true;
    case 'messages.readHistory':
    case 'messages.readMessageContents':
    case 'messages.readMentions':
    case 'messages.readReactions':
    case 'messages.readDiscussion':
    case 'messages.readSavedHistory':
    case 'messages.receivedMessages':
    case 'channels.readHistory':
    case 'channels.readMessageContents': {
      const peerId = resolveInputPeer(p.peer);
      if(peerId && p.max_id !== undefined) {
        state.readInbox[String(peerId)] = p.max_id;
        saveState();
      }
      return affected(0);
    }
    case 'messages.deleteMessages':
    case 'messages.deleteScheduledMessages': {
      const ids = p.id || [];
      state.extraMessages = state.extraMessages.filter((m) => !ids.includes(m.id));
      saveState();
      return affected(ids.length);
    }
    case 'messages.deleteHistory':
    case 'channels.deleteHistory':
      return affectedHistory();
    case 'messages.getMessagesViews': {
      const peerId = resolveInputPeer(p.peer);
      const ids = p.id || [];
      const views = ids.map((id: number) => ({_: 'messageViews', pFlags: {}, views: (messagesForPeer(peerId).find((m) => m.id === id)?.views || 0) + (p.increment ? 1 : 0)}));
      return {_: 'messages.messageViews', views, chats: [], users: []};
    }
    case 'messages.getMessageReadParticipants':
      return {_: 'messages.messageReadParticipants', pFlags: {}, participants: [], chats: [], users: []};
    case 'messages.getOutboxReadDate':
      return {_: 'outboxReadDate', date: now() - 60};
    case 'messages.getOnlines':
      return {_: 'chatOnlines', onlines: 3};
    case 'messages.getPeerSettings':
      return {_: 'messages.peerSettings', settings: peerSettings(), chats: [], users: []};
    case 'messages.getExtendedMedia':
    case 'messages.getPollResults':
    case 'messages.getMessagesReactions':
    case 'messages.sendReaction':
    case 'messages.sendPaidReaction':
    case 'messages.sendVote':
    case 'messages.addPollAnswer':
    case 'messages.deletePollAnswer':
    case 'messages.editMessage':
    case 'messages.forwardMessages':
    case 'messages.updatePinnedMessage':
    case 'messages.unpinAllMessages':
    case 'messages.updatePinnedForumTopic':
    case 'messages.createForumTopic':
    case 'messages.editForumTopic':
    case 'messages.toggleNoForwards':
    case 'messages.setHistoryTTL':
    case 'messages.setDefaultHistoryTTL':
    case 'messages.setChatTheme':
    case 'messages.setChatWallPaper':
    case 'messages.setChatAvailableReactions':
    case 'messages.setDefaultReaction':
    case 'messages.togglePeerTranslations':
    case 'messages.toggleTodoCompleted':
    case 'messages.deleteParticipantReactions':
    case 'messages.sendScheduledMessages':
    case 'messages.deleteChatUser':
    case 'messages.addChatUser':
    case 'messages.createChat':
    case 'messages.editChatTitle':
    case 'messages.editChatPhoto':
    case 'messages.editChatAbout':
    case 'messages.editChatAdmin':
    case 'messages.editChatDefaultBannedRights':
    case 'messages.editChatParticipantRank':
    case 'messages.migrateChat':
    case 'messages.deleteChat':
    case 'messages.importChatInvite':
    case 'folders.editPeerFolders':
      return emptyUpdates();
    case 'messages.toggleDialogPin':
    case 'messages.markDialogUnread':
    case 'messages.reorderPinnedDialogs':
    case 'messages.reorderPinnedSavedDialogs':
    case 'messages.toggleSavedDialogPin':
    case 'messages.reorderPinnedForumTopics':
    case 'messages.togglePaidReactionPrivacy':
    case 'messages.report':
    case 'messages.reportSpam':
    case 'messages.reportMessagesDelivery':
    case 'messages.reportMusicListen':
    case 'messages.reportReadMetrics':
    case 'messages.reportFeedEvents':
    case 'messages.reportSponsoredMessage':
    case 'messages.clickSponsoredMessage':
    case 'messages.viewSponsoredMessage':
    case 'messages.rateTranscribedAudio':
    case 'messages.saveGif':
    case 'messages.saveRecentSticker':
    case 'messages.clearRecentStickers':
    case 'messages.faveSticker':
    case 'messages.installStickerSet':
    case 'messages.uninstallStickerSet':
    case 'messages.reorderStickerSets':
    case 'messages.readFeaturedStickers':
    case 'messages.saveDefaultSendAs':
    case 'messages.updateSavedReactionTag':
    case 'messages.deleteExportedChatInvite':
    case 'messages.deleteRevokedExportedChatInvites':
    case 'messages.hideChatJoinRequest':
    case 'messages.hideAllChatJoinRequests':
      return true;
    case 'messages.deletePhoneCallHistory':
      return affected(0);
    case 'messages.getInlineBotResults':
      return {_: 'messages.botResults', pFlags: {}, query_id: '0', results: [], cache_time: 0, users: []};
    case 'messages.getBotCallbackAnswer':
      return {_: 'messages.botCallbackAnswer', pFlags: {}, cache_time: 0};
    case 'messages.getAttachedStickers':
      return [];
    case 'messages.getAdminsWithInvites':
      return {_: 'messages.chatAdminsWithInvites', admins: [], users: []};
    case 'messages.getExportedChatInvites':
      return {_: 'messages.exportedChatInvites', count: 0, invites: [], users: []};
    case 'messages.getChatInviteImporters':
      return {_: 'messages.chatInviteImporters', count: 0, importers: [], users: []};
    case 'messages.exportChatInvite':
    case 'messages.editExportedChatInvite':
      return {_: 'messages.exportedChatInvite', invite: {_: 'chatInviteExported', pFlags: {}, link: 'https://t.me/+localdemo', date: now(), admin_id: SELF_ID, usage_limit: 0, usage: 0}, users: [users[SELF_ID]]};
    case 'messages.checkChatInvite':
      return {_: 'chatInvite', pFlags: {channel: true, broadcast: false, public: false, megagroup: true}, title: 'Local Demo', about: '', photo: {_: 'chatPhotoEmpty'}, participants_count: 2, admins_count: 1};
    case 'messages.getFactCheck':
      return {_: 'factCheck', pFlags: {}};
    case 'messages.getWidgetPublicData':
      return {_: 'dataJSON', data: '{}'};
    case 'messages.getSponsoredMessages':
      return {_: 'messages.sponsoredMessagesEmpty'};
    case 'messages.getPollVotes':
      return {_: 'messages.pollVotes', votes: [], chats: [], users: [], count: 0};
    case 'messages.getStickerSet':
      return {_: 'messages.stickerSet', set: {_: 'stickerSet', pFlags: {}, id: '0', access_hash: '0', title: '', short_name: '', count: 0, hash: 0}, packs: [], keywords: [], documents: []};
    case 'messages.searchStickers':
      return {_: 'messages.foundStickersNotModified', hash: 0};
    case 'messages.getRecentStickers':
      return {_: 'messages.recentStickers', hash: 0, packs: [], stickers: [], dates: []};
    case 'messages.getFavedStickers':
      return {_: 'messages.favedStickers', hash: 0, packs: [], stickers: []};
    case 'messages.getSavedGifs':
      return {_: 'messages.savedGifs', hash: 0, gifs: []};
    case 'messages.getEmojiKeywordsDifference':
      return {_: 'emojiKeywordsDifference', lang_code: p.lang_code || 'en', from_version: 0, version: 1, keywords: []};
    case 'messages.getCustomEmojiDocuments':
      return [];
    case 'messages.getAvailableReactions':
      return {_: 'messages.availableReactions', hash: 0, reactions: []};
    case 'messages.getTopReactions':
    case 'messages.getRecentReactions':
    case 'messages.getDefaultTagReactions':
      return {_: 'messages.reactions', hash: 0, reactions: []};
    case 'messages.getSavedReactionTags':
      return {_: 'messages.savedReactionTags', hash: 0, tags: []};
    case 'messages.getAttachMenuBots':
      return {_: 'attachMenuBots', hash: 0, bots: [], users: []};

    // Users / contacts
    case 'users.getUsers': {
      const ids = (p.id || []).map((x: any) => x.user_id || x);
      return ids.map((id: number) => users[id] || {_: 'userEmpty', id});
    }
    case 'users.getFullUser':
      return userFull(resolveInputPeer(p.id));
    case 'users.getRequirementsToContact':
      return [];
    case 'contacts.getContacts': {
      const contactIds = [ANNA_ID, DMITRY_ID, MARIA_ID];
      return {
        _: 'contacts.contacts',
        contacts: contactIds.map((id) => ({_: 'contact', user_id: id, mutual: true})),
        saved_count: contactIds.length,
        users: contactIds.map((id) => users[id])
      };
    }
    case 'contacts.search': {
      const q = String(p.q || '').toLowerCase();
      const matches = Object.values(users).filter((u: any) => u.id !== SELF_ID && ([u.first_name, u.last_name, u.username].filter(Boolean).join(' ').toLowerCase().includes(q) || (u.username || '').toLowerCase().includes(q)));
      const chatMatches = Object.values(chats).filter((c: any) => (c.title || '').toLowerCase().includes(q) || (c.username || '').toLowerCase().includes(q));
      const my = matches.filter((u: any) => u.pFlags.contact).map((u: any) => outputPeer(u.id));
      const other = matches.filter((u: any) => !u.pFlags.contact).map((u: any) => outputPeer(u.id)).concat(chatMatches.map((c: any) => outputPeer(-c.id)));
      return {_: 'contacts.found', my_results: my, results: other, chats: chatMatches, users: matches};
    }
    case 'contacts.resolveUsername': {
      const username = String(p.username || '').replace(/^@/, '').toLowerCase();
      const u = Object.values(users).find((x: any) => (x.username || '').toLowerCase() === username);
      if(u) return {_: 'contacts.resolvedPeer', peer: outputPeer(u.id), chats: [], users: [u]};
      const c = Object.values(chats).find((x: any) => (x.username || '').toLowerCase() === username);
      if(c) return {_: 'contacts.resolvedPeer', peer: outputPeer(-c.id), chats: [c], users: []};
      throw makeError('USERNAME_NOT_OCCUPIED');
    }
    case 'contacts.resolvePhone':
      return {_: 'contacts.resolvedPeer', peer: outputPeer(SELF_PEER), chats: [], users: [users[SELF_ID]]};
    case 'contacts.getTopPeers':
      return {_: 'contacts.topPeers', categories: [], chats: [], users: []};
    case 'contacts.getBlocked':
      return {_: 'contacts.blocked', blocked: [], chats: [], users: []};
    case 'contacts.importContacts':
      return {_: 'contacts.importedContacts', imported: [], popular_invites: [], retry_contacts: [], users: []};
    case 'contacts.addContact':
      return {_: 'contacts.importedContacts', imported: [], popular_invites: [], retry_contacts: [], users: []};
    case 'contacts.deleteContacts':
      return emptyUpdates();
    case 'contacts.setBlocked':
    case 'contacts.toggleTopPeers':
    case 'contacts.resetTopPeerRating':
    case 'contacts.acceptContact':
    case 'contacts.editCloseFriends':
    case 'contacts.blockFromReplies':
      return true;
    case 'contacts.exportContactToken':
      return {_: 'exportedContactToken', url: 'https://t.me/contact/localdemo', expires: now() + 3600};
    case 'contacts.exportNoPaidMessagesToken':
      return {_: 'exportedContactToken', url: '', expires: now() + 3600};

    // Chats / channels
    case 'messages.getFullChat':
      return chatFull(+p.chat_id);
    case 'channels.getFullChannel':
      return chatFull(+(p.channel?.channel_id || 0));
    case 'channels.getChannels': {
      const ids = (p.id || []).map((x: any) => x.channel_id || x);
      return {_: 'messages.chats', chats: ids.map((id: number) => chats[id]).filter(Boolean)};
    }
    case 'channels.getParticipants': {
      const chatId = +(p.channel?.channel_id || 0);
      const ids = chatId === GROUP_ID ? [SELF_ID, ANNA_ID, DMITRY_ID, MARIA_ID, PAVEL_ID] : [SELF_ID, ANNA_ID, DMITRY_ID];
      const participants = ids.map((id, i) => ({_: i === 0 ? 'channelParticipantCreator' : 'channelParticipant', user_id: id, date: now() - 86400, admin_rights: i === 0 ? {_: 'chatAdminRights', pFlags: {change_info: true, post_messages: true, edit_messages: true, delete_messages: true, ban_users: true, invite_users: true, pin_messages: true, add_admins: true, manage_call: true, anonymous: false, other: true}} : undefined}));
      return {_: 'channels.channelParticipants', count: ids.length, participants, chats: chats[chatId] ? [chats[chatId]] : [], users: ids.map((id) => users[id]).filter(Boolean)};
    }
    case 'channels.getParticipant': {
      const userId = resolveInputPeer(p.participant);
      return {_: 'channels.channelParticipant', participant: {_: 'channelParticipant', user_id: userId, date: now() - 86400}, chats: [], users: users[userId] ? [users[userId]] : []};
    }
    case 'channels.getSendAs':
      return {_: 'channels.sendAsPeers', peers: [{_: 'sendAsPeer', pFlags: {premium_required: false}, peer: outputPeer(SELF_PEER)}], chats: [], users: [users[SELF_ID]]};
    case 'channels.getGroupsForDiscussion':
      return {_: 'messages.chats', chats: []};
    case 'channels.getMessageAuthor':
      return users[SELF_ID];
    case 'channels.checkUsername':
    case 'account.checkUsername':
      return true;
    case 'channels.joinChannel':
    case 'channels.leaveChannel':
    case 'channels.inviteToChannel':
    case 'channels.editAdmin':
    case 'channels.editBanned':
    case 'channels.editTitle':
    case 'channels.editPhoto':
    case 'channels.deleteChannel':
    case 'channels.deleteMessages':
    case 'channels.toggleSignatures':
    case 'channels.toggleSlowMode':
    case 'channels.toggleJoinRequest':
    case 'channels.setDiscussionGroup':
    case 'channels.updateUsername':
    case 'channels.toggleUsername':
    case 'channels.reorderUsernames':
    case 'channels.deactivateAllUsernames':
    case 'channels.convertToGigagroup':
    case 'channels.reportSpam':
    case 'channels.setBoostsToUnblockRestrictions':
    case 'channels.setMainProfileTab':
    case 'channels.updatePaidMessagesPrice':
    case 'channels.editChannelNews':
      return emptyUpdates();
    case 'channels.checkSearchPostsFlood':
      return {_: 'channels.searchPostsFlood', pFlags: {}, wait_time: 0};

    // Account / settings
    case 'account.getAuthorizations':
      return {
        _: 'account.authorizations',
        authorization_ttl_days: 365,
        authorizations: [{
          _: 'authorization',
          pFlags: {current: true, official_app: true},
          hash: '1',
          device_model: 'Local Browser',
          platform: 'Web',
          system_version: 'Local',
          api_id: 2496,
          app_name: 'Telegram Web K (local)',
          app_version: '2.3',
          date_created: now() - 86400,
          date_active: now(),
          ip: '127.0.0.1',
          country: 'Local',
          region: ''
        }]
      };
    case 'account.getPassword':
      return {
        _: 'account.password',
        pFlags: {has_password: false},
        new_algo: {_: 'passwordKdfAlgoUnknown'},
        new_secure_algo: {_: 'securePasswordKdfAlgoUnknown'},
        secure_random: new Uint8Array(0),
        hint: '',
        email_unconfirmed_pattern: ''
      };
    case 'account.getPrivacy':
      return {_: 'account.privacyRules', rules: [{_: 'privacyValueAllowAll'}], chats: [], users: []};
    case 'account.setPrivacy':
      return {_: 'account.privacyRules', rules: p.rules || [{_: 'privacyValueAllowAll'}], chats: [], users: []};
    case 'account.getGlobalPrivacySettings':
      return {_: 'globalPrivacySettings', pFlags: {display_gifts_button: true}};
    case 'account.setGlobalPrivacySettings':
      return p.settings || {_: 'globalPrivacySettings', pFlags: {}};
    case 'account.getContentSettings':
      return {_: 'account.contentSettings', pFlags: {sensitive_enabled: true, sensitive_can_change: true}};
    case 'account.setContentSettings':
      return {_: 'account.contentSettings', pFlags: {sensitive_enabled: !!p.sensitive_enabled, sensitive_can_change: true}};
    case 'account.getNotifySettings':
      return notifySettings();
    case 'account.updateNotifySettings':
    case 'account.resetNotifySettings':
      return true;
    case 'account.getNotifyExceptions':
      return emptyUpdates();
    case 'account.getAutoDownloadSettings': {
      const mk = (photo: number, video: number) => ({_: 'autoDownloadSettings', pFlags: {}, photo_size_max: photo, video_size_max: video, file_size_max: video, video_upload_maxbitrate: 100, small_queue_active_operations_max: 10, large_queue_active_operations_max: 10});
      return {_: 'account.autoDownloadSettings', low: mk(100000, 1000000), medium: mk(500000, 5000000), high: mk(1000000, 20000000)};
    }
    case 'account.getWebAuthorizations':
      return {_: 'account.webAuthorizations', authorizations: [], users: []};
    case 'account.getPasskeys':
      return {_: 'account.passkeys', passkeys: []};
    case 'account.getReactionsNotifySettings':
      return {_: 'reactionsNotifySettings', pFlags: {}, show_previews: true, sound: {_: 'notificationSoundDefault'}};
    case 'account.getContactSignUpNotification':
      return false;
    case 'account.getSavedMusicIds':
      return {_: 'account.savedMusicIds', ids: []};
    case 'account.getPaidMessagesRevenue':
      return {_: 'account.paidMessagesRevenue', stars_amount: 0};
    case 'account.updateStatus':
      return true;
    case 'account.updateProfile': {
      if(p.first_name !== undefined) state.self.first_name = p.first_name;
      if(p.last_name !== undefined) state.self.last_name = p.last_name;
      if(p.about !== undefined) state.self.about = p.about;
      users[SELF_ID].first_name = state.self.first_name;
      users[SELF_ID].last_name = state.self.last_name;
      saveState();
      return users[SELF_ID];
    }
    case 'account.updateUsername':
      state.self.username = p.username || '';
      users[SELF_ID].username = state.self.username;
      saveState();
      return users[SELF_ID];
    case 'account.setAccountTTL':
    case 'account.setAuthorizationTTL':
    case 'account.setContactSignUpNotification':
    case 'account.setReactionsNotifySettings':
    case 'account.toggleSponsoredMessages':
    case 'account.toggleNoPaidMessagesException':
    case 'account.registerDevice':
    case 'account.unregisterDevice':
    case 'account.deleteAccount':
    case 'account.resetAuthorization':
    case 'account.resetWebAuthorization':
    case 'account.resetWebAuthorizations':
    case 'account.changeAuthorizationSettings':
    case 'account.updateEmojiStatus':
    case 'account.updatePersonalChannel':
    case 'account.setMainProfileTab':
    case 'account.reorderUsernames':
    case 'account.toggleUsername':
    case 'account.reportProfilePhoto':
    case 'account.saveMusic':
    case 'account.deletePasskey':
    case 'account.confirmBotConnection':
    case 'account.toggleConnectedBotPaused':
    case 'account.disablePeerConnectedBot':
      return true;
    case 'account.getTmpPassword':
      return {_: 'account.tmpPassword', tmp_password: new Uint8Array(32), valid_until: now() + 60};
    case 'account.getThemes':
      return {_: 'account.themes', hash: 0, themes: []};
    case 'account.getWallPapers':
      return {_: 'account.wallPapers', hash: 0, wallpapers: []};
    case 'account.getWallPaper':
      return {_: 'wallPaperNoFile', id: '0', pFlags: {default: true}, settings: {_: 'wallPaperSettings', pFlags: {}, background_color: 0}};
    case 'account.getUniqueGiftChatThemes':
      return {_: 'account.uniqueGiftChatThemes', themes: [], next_offset: ''};

    // Payments / stars / gifts
    case 'payments.getStarsStatus':
    case 'payments.getStarsTransactions':
    case 'payments.getStarsSubscriptions':
      return starsStatus();
    case 'payments.getStarsTopupOptions':
    case 'payments.getStarsGiftOptions':
      return [100, 500, 1000, 5000, 25000].map((stars) => ({_: 'starsTopupOption', pFlags: {}, stars, currency: 'EUR', amount: Math.round(stars * 1.3)}));
    case 'payments.getStarsGiveawayOptions':
      return [];
    case 'payments.getStarGifts':
      return {_: 'payments.starGifts', hash: 0, gifts: [], chats: [], users: []};
    case 'payments.getSavedStarGifts':
      return {_: 'payments.savedStarGifts', count: 0, gifts: [], chats: [], users: []};
    case 'payments.checkCanSendGift':
      return {_: 'payments.checkCanSendGiftResultOk'};
    case 'payments.getPremiumGiftCodeOptions':
      return [];
    case 'payments.getCurrencyRates':
      return {_: 'payments.currencyRates', rates: []};
    case 'payments.getOnrampProviders':
      return [];
    case 'payments.clearSavedInfo':
    case 'payments.saveStarGift':
    case 'payments.toggleStarGiftsPinnedToTop':
    case 'payments.toggleChatStarGiftNotifications':
    case 'payments.deleteStarGiftCollection':
    case 'payments.updateStarGiftCollection':
    case 'payments.reorderStarGiftCollections':
      return true;
    case 'payments.getResaleStarGifts':
      return {_: 'payments.resaleStarGifts', count: 0, gifts: [], attributes: [], attributes_hash: 0, counters: []};
    case 'payments.getBankCardData':
    case 'payments.getPaymentForm':
    case 'payments.getPaymentReceipt':
    case 'payments.sendPaymentForm':
    case 'payments.sendStarsForm':
    case 'payments.validateRequestedInfo':
    case 'payments.getUniqueStarGift':
    case 'payments.getStarGiftUpgradePreview':
    case 'payments.getStarGiftWithdrawalUrl':
    case 'payments.getSavedStarGift':
    case 'payments.convertStarGift':
    case 'payments.transferStarGift':
    case 'payments.createStarGiftCollection':
    case 'payments.createOnrampSession':
      throw makeError('PAYMENT_FAILED');

    // Premium / boosts
    case 'premium.getBoostsStatus':
      return {_: 'premium.boostsStatus', pFlags: {}, level: 0, current_level_boosts: 0, boosts: 0, gift_boosts: 0, next_level_boosts: 1, boost_url: 'https://t.me/boost/localdemo'};
    case 'premium.getMyBoosts':
      return {_: 'premium.myBoosts', my_boosts: [], chats: [], users: []};
    case 'premium.getBoostsList':
      return {_: 'premium.boostsList', count: 0, boosts: [], users: []};

    // Stories
    case 'stories.getPeerMaxIDs':
      return [];
    case 'stories.getPeerStories': {
      const peerId = resolveInputPeer(p.peer);
      return {_: 'stories.peerStories', stories: {_: 'peerStories', peer: outputPeer(peerId), stories: []}, chats: [], users: []};
    }
    case 'stories.getStoriesByID':
    case 'stories.getStoriesArchive':
    case 'stories.getAlbumStories':
      return {_: 'stories.stories', count: 0, stories: [], chats: [], users: []};
    case 'stories.getAllStories':
      return {_: 'stories.allStoriesNotModified', pFlags: {}, state: '', stealth_mode: {_: 'storiesStealthMode'}};
    case 'stories.getAlbums':
      return {_: 'stories.albums', hash: 0, albums: []};
    case 'stories.canSendStory':
      return {_: 'stories.canSendStoryCount', count_remains: 0};
    case 'stories.getChatsToSend':
      return {_: 'messages.chats', chats: []};
    case 'stories.getStoryViewsList':
      return {_: 'stories.storyViewsList', count: 0, views_count: 0, forwards_count: 0, reactions_count: 0, views: [], chats: [], users: []};
    case 'stories.getStoryReactionsList':
      return {_: 'stories.storyReactionsList', count: 0, reactions: [], chats: [], users: []};
    case 'stories.createAlbum':
    case 'stories.deleteAlbum':
    case 'stories.deleteStories':
    case 'stories.editStory':
    case 'stories.reorderAlbums':
    case 'stories.updateAlbum':
      return emptyUpdates();

    // Feed / misc
    case 'feed.getSponsoredMessages':
      return {_: 'messages.sponsoredMessagesEmpty'};
    case 'feed.readFeed':
    case 'feed.setInterestCategories':
      return true;
    case 'messages.composeMessageWithAI':
    case 'messages.composeRichMessageWithAI':
    case 'messages.summarizeText':
    case 'messages.translateText':
    case 'messages.translateRichMessage':
    case 'messages.startBot':
    case 'messages.sendBotRequestedPeer':
    case 'messages.sendWebViewData':
    case 'messages.acceptUrlAuth':
    case 'messages.requestUrlAuth':
    case 'messages.requestChatJoinWebView':
    case 'messages.getBotWidgetQueryAnswer':
      throw makeError('BOT_INVALID');
    case 'upload.getFile':
    case 'upload.getWebFile':
      throw makeError('FILE_INVALID');
    case 'photos.getUserPhotos':
      return {_: 'photos.photos', photos: [], users: []};
    case 'photos.deletePhotos':
      return [];
    case 'photos.uploadProfilePhoto':
    case 'photos.updateProfilePhoto':
    case 'photos.uploadContactProfilePhoto':
      throw makeError('PHOTO_INVALID');
    case 'bots.getBotInfo':
      return {_: 'bots.botInfo', pFlags: {}, name: 'Local Bot', about: 'Локальный бот', description: '', commands: [], users: []};
    case 'bots.getAdminedBots':
      return {_: 'bots.adminedBots', users: []};
    case 'bots.checkUsername':
      return true;
    case 'bots.setBotInfo':
    case 'bots.toggleUsername':
    case 'bots.reorderUsernames':
    case 'bots.createBot':
      return true;
    case 'bots.getRequestedWebViewButton':
      return {_: 'bots.requestedWebViewButton', pFlags: {}, button_text: 'Open', web_view_url: ''};
    case 'bots.checkDownloadFileParams':
      return true;
    case 'bots.invokeWebViewCustomMethod':
      return {_: 'dataJSON', data: '{}'};
    case 'phone.getGroupCallJoinAs':
      return {_: 'phone.groupCallJoinAs', peers: [], chats: [], users: []};
    case 'phone.getGroupCall':
    case 'phone.getGroupParticipants':
    case 'phone.getGroupCallStreamChannels':
    case 'phone.getGroupCallStreamRtmpUrl':
    case 'phone.getGroupCallChainBlocks':
      throw makeError('GROUPCALL_INVALID');
    case 'wallet.getState':
      return {_: 'wallet.state', pFlags: {}, balance: '0', address: '', status: 'none'};
    case 'wallet.getTransactions':
      return {_: 'wallet.transactions', transactions: [], next_offset: ''};
    case 'wallet.getNfts':
      return {_: 'wallet.nfts', nfts: [], next_offset: ''};
    case 'wallet.getGaslessInfo':
      return {_: 'wallet.gaslessInfo', pFlags: {}, transfers_left: 0, min_nanos: '0'};
    case 'wallet.getProofChallenge':
      return {_: 'wallet.proofChallenge', challenge: ''};
    case 'wallet.getUserAddresses':
      return {_: 'wallet.userAddresses', addresses: []};
    case 'wallet.getExistingWaltBalance':
      return {_: 'wallet.existingWaltBalance', balance: '0'};
    case 'wallet.getBackupHolderDcs':
      return {_: 'wallet.backupHolderDcs', dcs: []};
    case 'wallet.getTransactionsByIDs':
    case 'wallet.getTransactionsByMsgHash':
      return {_: 'wallet.transactions', transactions: []};
    case 'wallet.tonConnectGetSessions':
      return {_: 'wallet.tonConnectSessions', sessions: []};
    case 'wallet.tonConnectGetPending':
      return {_: 'wallet.tonConnectPending', requests: []};
    case 'wallet.tonConnectNextEventId':
      return {_: 'wallet.tonConnectNextEventId', event_id: '0'};
    case 'toncenter.performApiRequest':
      return {_: 'dataJSON', data: '{}'};
    case 'toncenter.getStreamingUrl':
      return {_: 'toncenter.streamingUrl', url: ''};
    case 'fragment.getCollectibleInfo':
      throw makeError('COLLECTIBLE_INVALID');
    case 'communities.getPeerLinkRequests':
      return {_: 'communities.peerLinkRequests', requests: [], chats: [], users: []};
    case 'communities.getParticipantJoinedChats':
      return {_: 'messages.chats', chats: []};
    case 'aicompose.getTones':
      return {_: 'aicompose.tones', tones: []};
    case 'aicompose.getTone':
    case 'aicompose.getToneExample':
      throw makeError('TONE_INVALID');
    default:
      console.warn('[localDemo] unhandled API method:', method, p);
      return {_: 'boolTrue'};
  }
}
