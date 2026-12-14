// Telegram -> SMS bot & EDUCO LMS SMS Gateway Integratori
// Node.js 18+ talab qilinadi. Tashqi kutubxonasiz (native fetch) ishlaydi.
// Ishga tushirish: node bot.js (yoki "npm run dev" orqali avtomatik)

import fs from 'fs';
import path from 'path';
import net from 'net';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Bitta kompyuterda faqat 1 ta bot jarayoni ishlashini ta'minlash (Singleton Mutex)
const LOCK_PORT = 59123;
function acquireSingletonLock() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log('ℹ️ [bot.js] Boshqa bot jarayoni allaqachon ishlab turibdi. Ushbu nusxa to‘xtatildi.');
        process.exit(0);
      }
      resolve(false);
    });
    s.once('listening', () => resolve(true));
    s.listen(LOCK_PORT, '127.0.0.1');
  });
}

// ====== ASOSIY SOZLAMALAR ======
const SMS_BOT_TOKEN = process.env.SMS_BOT_TOKEN || process.env.BOT_TOKEN || '6939455511:AAEqJaFE5tmifCzNvknwq9QtPCJdXbQI8PE';
const LMS_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '9049935207:AAG2b-t507eJCpf31RMDIm4gFpbUuhFOI7g';
const ADMIN_IDS = (process.env.ADMIN_IDS || '1594150529').split(',').map((s) => s.trim()).filter(Boolean);
const SMS_USER = process.env.SMS_USER || 'YWN0HB';
const SMS_PASS = process.env.SMS_PASS || '3uqeznmcfmendv';
const SMS_API = 'https://api.sms-gate.app/3rdparty/v1';
const DB_PATH = path.resolve(__dirname, '.data', 'db.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const auth = 'Basic ' + Buffer.from(`${SMS_USER}:${SMS_PASS}`).toString('base64');
const TG = `https://api.telegram.org/bot${SMS_BOT_TOKEN}`;

// --- DB YORDAMCHI FUNKSIYALARI ---
function getDb() {
  try {
    if (fs.existsSync(DB_PATH)) {
      return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    }
  } catch (e) {
    console.error('[DB Read Error]', e.message);
  }
  return {};
}

function saveDb(db) {
  try {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    db._sync_version = (db._sync_version || 0) + 1;
    db._updated_at = Date.now();
    const tmpFile = `${DB_PATH}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_PATH);
  } catch (e) {
    console.error('[DB Save Error]', e.message);
  }
}

// --- CLOUDFLARE SYNC: Termux & Remote Server Qo'llab-quvvatlash ---
const CLOUD_SYNC_URL = process.env.CLOUD_SYNC_URL || 'https://educo-lms.pages.dev';
let lastCloudSyncAt = 0;

async function syncCloudStore() {
  if (!CLOUD_SYNC_URL) return;
  const now = Date.now();
  if (now - lastCloudSyncAt < 4000) return;
  lastCloudSyncAt = now;

  try {
    const res = await fetch(`${CLOUD_SYNC_URL}/api/sync-store?force=1`);
    if (!res.ok) return;
    const cloudData = await res.json();
    if (!cloudData || typeof cloudData !== 'object') return;

    const db = getDb();
    let changed = false;

    const cloudDeleted = new Set(Array.isArray(cloudData._deleted_ids) ? cloudData._deleted_ids : []);
    if (cloudDeleted.size > 0) {
      const localDeleted = new Set(db._deleted_ids || []);
      cloudDeleted.forEach((id) => localDeleted.add(id));
      db._deleted_ids = Array.from(localDeleted);
      if (Array.isArray(db.educo_db_sms_queue) && db.educo_db_sms_queue.length > 0) {
        const filtered = db.educo_db_sms_queue.filter((q) => !cloudDeleted.has(q.id));
        if (filtered.length !== db.educo_db_sms_queue.length) {
          db.educo_db_sms_queue = filtered;
          changed = true;
        }
      }
    }

    if (Array.isArray(cloudData.educo_db_sms_queue)) {
      db.educo_db_sms_queue = db.educo_db_sms_queue || [];
      for (const cloudItem of cloudData.educo_db_sms_queue) {
        if (!cloudItem || !cloudItem.id || cloudDeleted.has(cloudItem.id)) continue;
        const localIdx = db.educo_db_sms_queue.findIndex((q) => q.id === cloudItem.id);
        if (localIdx === -1) {
          db.educo_db_sms_queue.push(cloudItem);
          changed = true;
        } else if (cloudItem.status && localIdx >= 0) {
          if (db.educo_db_sms_queue[localIdx].status === 'pending' && cloudItem.status !== 'pending') {
            db.educo_db_sms_queue[localIdx] = cloudItem;
            changed = true;
          }
        }
      }
    }

    if (cloudData.educo_db_sms_settings) {
      db.educo_db_sms_settings = {
        ...db.educo_db_sms_settings,
        ...cloudData.educo_db_sms_settings,
      };
      changed = true;
    }

    if (changed) {
      saveDb(db);
    }
  } catch (_) {}
}

async function pushQueueToCloud() {
  if (!CLOUD_SYNC_URL) return;
  try {
    await syncCloudStore();
    const db = getDb();
    const queue = db.educo_db_sms_queue || [];
    await fetch(`${CLOUD_SYNC_URL}/api/sync-store`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ educo_db_sms_queue: queue }),
    });
  } catch (_) {}
}

// --- TELEGRAM API WRAPPER ---
async function tg(method, body) {
  try {
    const r = await fetch(`${TG}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return await r.json();
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function notifyAdmins(text, parseMode = 'HTML') {
  for (const adminId of ADMIN_IDS) {
    await tg('sendMessage', {
      chat_id: adminId,
      text,
      parse_mode: parseMode,
    });
  }
}

// --- TELEFONDAGI SMS GATEWAY (API) ---
async function smsApi(method, pathStr, body) {
  const r = await fetch(SMS_API + pathStr, {
    method,
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401) throw new Error('SMS Gateway Username yoki Password noto‘g‘ri');
    throw new Error(j.message || `HTTP ${r.status}`);
  }
  return j;
}

// Telefon qurilmasining online/offline holatini tekshirish
async function checkDeviceStatus() {
  try {
    const devices = await smsApi('GET', '/devices');
    const dev = Array.isArray(devices) ? devices[0] : null;
    if (!dev) return { online: false, name: 'Qurilma topilmadi', diffMinutes: 999 };

    const lastSeen = new Date(dev.lastSeen || 0);
    const diffMinutes = Math.round((Date.now() - lastSeen.getTime()) / 60000);
    const isOnline = diffMinutes <= 3; // 3 daqiqa ichida signal bergan bo'lsa online

    return {
      online: isOnline,
      name: dev.name || 'Android Qurilma',
      lastSeenIso: dev.lastSeen,
      diffMinutes,
      lastSeenFormatted: lastSeen.toLocaleTimeString('uz-UZ'),
    };
  } catch (err) {
    return { online: false, name: 'Xatolik', diffMinutes: 999, error: err.message };
  }
}

const sendSms = (phone, text) =>
  smsApi('POST', '/messages', {
    textMessage: { text },
    phoneNumbers: ['+' + phone.replace(/^\+/, '')],
  });

// Telefon haqiqatan yuborganligini tekshirish (60 soniyagacha)
async function waitStatus(id) {
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    try {
      const s = await smsApi('GET', `/messages/${id}`);
      if (['Sent', 'Delivered', 'Failed'].includes(s?.state)) return s;
    } catch (_) {
      return null;
    }
  }
  return null;
}

// Fondagi xabarlarning yetkazilganlik (Delivered) holatini kuzatib borish
async function checkPendingDeliveries() {
  try {
    const db = getDb();
    const queue = db.educo_db_sms_queue || [];
    const pending = queue.filter((q) => q.status === 'sent' && !q.delivered_at && q.tracking_id);
    if (!pending.length) return;

    for (const item of pending) {
      try {
        const s = await smsApi('GET', `/messages/${item.tracking_id}`);
        if (s && (s.state === 'Delivered' || s.state === 'Sent')) {
          item.delivered_at = new Date().toISOString();
          saveDb(db);
          pushQueueToCloud().catch(() => {});
          if (item.admin_message_id && item.admin_chat_id) {
            await tg('editMessageText', {
              chat_id: item.admin_chat_id,
              message_id: item.admin_message_id,
              text:
                `✅ <b>SMS Muvaffaqiyatli Yetkazildi!</b>\n\n` +
                `👤 <b>Qabul qiluvchi:</b> ${item.recipient_name || 'Foydalanuvchi'}\n` +
                `📱 <b>Telefon:</b> ${item.recipient_phone}\n` +
                `💬 <b>Xabar:</b> <i>"${item.message_text}"</i>\n` +
                `🕒 <b>Vaqt:</b> ${new Date().toLocaleTimeString('uz-UZ')}\n` +
                `📶 <b>Holat:</b> ${s.state === 'Delivered' ? 'Yetkazildi (Delivered)' : 'Yuborildi (Sent)'}`,
              parse_mode: 'HTML',
            });
            item.admin_message_id = null; // faqat bir marta yangilash
            saveDb(db);
          }
        }
      } catch (_) {}
    }
  } catch (_) {}
}

// --- MATNNI PARSE QILISH ---
function parsePhoneAndText(raw) {
  const re = /\s*(\S+)/y;
  let digits = '';
  let end = 0;
  let m;
  while ((m = re.exec(raw))) {
    if (!/^[+\d()\-]+$/.test(m[1])) break;
    digits += m[1].replace(/\D/g, '');
    end = re.lastIndex;
    if (digits.startsWith('998') ? digits.length >= 12 : digits.length >= 9) break;
  }
  if (digits.length === 9) digits = '998' + digits;
  if (!/^998\d{9}$/.test(digits)) {
    return { error: 'Telefon raqam noto‘g‘ri. Misol: +998935821774 Salom' };
  }
  const text = raw.slice(end).trim();
  if (!text) return { error: 'Matn yozilmagan. Misol: +998935821774 Salom' };
  return { phone: digits, text };
}

// ==============================================================================
// 1. KETMA-KET (SEQUENTIAL FIFO) SMS NAVBAT TIZIMI
// Talab: 1-nomeri boradi va u yuborilishi bilan 2-si boradi.
// Bitta yuborildimi, toki ketmaguncha keyingisiga o'tmaydi va SMS ketmay qolmaydi!
// ==============================================================================
let isQueueProcessing = false;
let lastOfflineAlertAt = 0;

async function processSequentialQueue() {
  if (isQueueProcessing) return;
  isQueueProcessing = true;

  try {
    await syncCloudStore();
    const db = getDb();
    const queue = db.educo_db_sms_queue || [];
    const settings = db.educo_db_sms_settings || {};
    const debtorSmsEnabled = Boolean(settings.debtor_sms_enabled);
    const debtorStartDate = settings.debtor_sms_start_date || '2026-12-01';
    const todayStr = new Date().toISOString().split('T')[0];
    const dateReached = todayStr >= debtorStartDate;
    const allowDebtorSms = debtorSmsEnabled && dateReached;

    // Davomat xabarlarini aniqlash (Davomat SMS lari HECH QACHON to'xtatilmaydi, zudlik bilan ketadi!)
    const isAttendanceMsg = (item) =>
      item &&
      (item.category === 'attendance' ||
        item.recipient_category === 'attendance' ||
        item.id?.startsWith('sms-att-') ||
        item.idempotency_key?.startsWith('sms-att-') ||
        (item.message_text &&
          (item.message_text.includes('QATNASHMADI') ||
            item.message_text.includes('Darsga kelmadi') ||
            item.message_text.includes('KECH QOLIB') ||
            item.message_text.includes('KECHIKIB') ||
            item.message_text.includes('darsga yetib keldi') ||
            item.message_text.includes('qatnashdi') ||
            item.message_text.includes('sababli holatda qoldirishi'))));

    // Test yoki qo'lda kiritilgan sinov SMS larini aniqlash (Doimo o'tadi)
    const isTestMsg = (item) =>
      item &&
      (item.category === 'test' ||
        item.category === 'manual' ||
        item.recipient_type === 'test' ||
        item.recipient_type === 'manual' ||
        item.id?.startsWith('sms-test-') ||
        item.id?.startsWith('test-') ||
        item.id?.startsWith('sms-manual-'));

    // Qarzdorlik yoki to'lov xabarlarini aniqlash (faqat oylik to'lov qarzdorlari)
    const isDebtorMsg = (item) =>
      item &&
      !isAttendanceMsg(item) &&
      !isTestMsg(item) &&
      (item.category === 'tuition' ||
        item.category === 'debtor' ||
        item.recipient_type === 'debtor' ||
        (item.message_text &&
          (item.message_text.includes('to‘lov') ||
            item.message_text.includes('qarzdor') ||
            item.message_text.includes("to'lov"))));

    // QAT'IY TALAB: Bot orqali avtomatik tarzda FAQAT davomat va test/manual SMS lari yuboriladi!
    // Qarzdorlar SMS lari bot tomonidan avtomatik yuborilmaydi.
    // Ular faqat admin saytdan "Jismoniy Yuborish" tugmasini bosganda (manual_approved === true) yuboriladi.
    const pendingItems = queue.filter((q) => {
      const normStatus = String(q.status || '').toLowerCase();
      if (normStatus !== 'pending') return false;

      // 1. Davomat SMS lari - zudlik bilan avtomatik ketadi!
      if (isAttendanceMsg(q)) return true;

      // 2. Test yoki manual SMS lar - zudlik bilan avtomatik ketadi!
      if (isTestMsg(q)) return true;

      // 3. Qarzdorlik SMS lari: FAQAT admin jismonan "Yuborish" tugmasini bosgandagina ketadi!
      if (isDebtorMsg(q)) {
        return Boolean(q.manual_approved || q.is_manual_send);
      }

      return false;
    });

    if (pendingItems.length === 0) {
      isQueueProcessing = false;
      return;
    }

    // Navbatdagi birinchi element (FIFO)
    const currentItem = pendingItems[0];
    const totalPending = pendingItems.length;

    // Telefon raqamni tozalash
    let cleanPhone = (currentItem.recipient_phone || '').replace(/\D/g, '');
    if (cleanPhone.length === 9) cleanPhone = '998' + cleanPhone;

    if (!/^998\d{9}$/.test(cleanPhone)) {
      currentItem.status = 'failed';
      currentItem.error_message = 'Telefon raqam formati noto‘g‘ri';
      saveDb(db);
      isQueueProcessing = false;
      return;
    }

    // Dasturiy unit-testlardan (masalan 'Katta masshtabli test xabari' yoki soxta 9010000xx raqamlari) kelgan soxta navbatlarni bloklash
    const isMockUnitTest = (item) =>
      item &&
      (item.id?.includes('batch50') ||
        item.id?.includes('test-batch') ||
        item.message_text?.includes('Katta masshtabli test') ||
        item.recipient_phone?.includes('9010000'));

    if (isMockUnitTest(currentItem)) {
      console.warn(`[SMS Xavfsizlik] 🛑 Soxta unit-test SMS bekor qilindi (+${cleanPhone})`);
      currentItem.status = 'cancelled';
      currentItem.error_message = 'Avtomatlashtirilgan soxta test xabari bekor qilindi';
      saveDb(db);
      isQueueProcessing = false;
      return;
    }

    const messageText = currentItem.message_text || '';
    const recipientName = currentItem.recipient_name || 'Hurmatli foydalanuvchi';
    const isAtt = isAttendanceMsg(currentItem);
    const tag = isAtt
      ? `📋 Davomat (${currentItem.attendance_status === 'late' ? 'Kechikkan' : currentItem.attendance_status === 'absent' ? 'Kelmadi' : 'Qatnashgan'})`
      : currentItem.course_name
        ? `📚 ${currentItem.course_name}`
        : '📌 Bildirishnoma';

    // Holatni "processing" ga o'tkazish
    currentItem.status = 'processing';
    currentItem.last_attempt_at = new Date().toISOString();
    saveDb(db);

    console.log(`\n[SMS Navbat] ⏳ [1/${totalPending}] Yuborilmoqda: +${cleanPhone} (${recipientName})`);

    // Telegram adminga xabar berish (Faqat qo'lda yuborilgan yoki test SMS larda to'g'ridan-to'g'ri xabar beriladi)
    // Ommaviy avtomatik SMS larda (davomat, qarzdorlar) adminga xabar to'lib ketmasligi uchun faqat xatolikda aytiladi
    const isManual = isTestMsg(currentItem) || currentItem.recipient_type === 'manual';
    const targetChatId = currentItem.source_chat_id || ADMIN_IDS[0] || '1594150529';
    let adminNote = null;

    if (isManual) {
      const devStatus = await checkDeviceStatus().catch(() => null);
      let offlineWarning = '';
      if (devStatus && !devStatus.online) {
        offlineWarning = `\n\n⚠️ <b>Diqqat:</b> Planshetingiz (${devStatus.name}) ayni paytda <b>offline</b> (${devStatus.diffMinutes} daqiqadan beri internetga ulanmagan)! Planshet internetini va SMSGate ilovasini tekshiring.`;
      }

      const tgAlertMsg =
        `📤 <b>SMS Navbatdan yuborilmoqda (Qoldi: ${totalPending} ta):</b>\n\n` +
        `👤 <b>Qabul qiluvchi:</b> ${recipientName}\n` +
        `📱 <b>Telefon:</b> +${cleanPhone}\n` +
        `🏷 <b>Turi:</b> ${tag}\n` +
        `💬 <b>Xabar:</b> <i>"${messageText}"</i>\n\n` +
        `⏳ <i>Telefonga uzatildi, natija kutilmoqda...</i>` +
        offlineWarning;

      adminNote = await tg('sendMessage', {
        chat_id: targetChatId,
        text: tgAlertMsg,
        parse_mode: 'HTML',
      });
    }

    // 2. Telefondagi SMS Gateway ilovasiga yuborish
    let jobId = currentItem.tracking_id;
    if (!jobId) {
      try {
        const job = await sendSms(cleanPhone, messageText);
        if (job && job.id) {
          jobId = job.id;
          currentItem.tracking_id = jobId;
          saveDb(db);
        }
      } catch (err) {
        console.error(`[SMS Navbat] ❌ API xatosi (+${cleanPhone}):`, err.message);
      }
    }

    if (!jobId) {
      currentItem.attempts = (currentItem.attempts || 0) + 1;
      const maxRetries = currentItem.max_attempts || 3;
      currentItem.status = currentItem.attempts >= maxRetries ? 'failed' : 'pending';
      currentItem.error_message = 'SMS Gateway ga uzatib bo‘lmadi';
      saveDb(db);

      if (adminNote?.result?.message_id) {
        await tg('editMessageText', {
          chat_id: targetChatId,
          message_id: adminNote.result.message_id,
          text: `❌ <b>Xatolik yuz berdi:</b>\n📱 +${cleanPhone} (${recipientName})\n⚠️ Sabab: Gateway serveriga ulanib bo‘lmadi.\nQayta urinish: ${currentItem.attempts}/${maxRetries}`,
          parse_mode: 'HTML',
        });
      }

      await sleep(3000);
      isQueueProcessing = false;
      return;
    }

    // 3. Telefon yuborganligini tekshirish
    const statusResult = await waitStatus(jobId);
    const nowIso = new Date().toISOString();

    if (statusResult && (statusResult.state === 'Delivered' || statusResult.state === 'Sent')) {
      // MUVAFFAQIYATLI KETDI!
      currentItem.status = 'sent';
      currentItem.sent_at = nowIso;
      currentItem.delivered_at = statusResult.state === 'Delivered' ? nowIso : null;
      currentItem.error_message = null;

      // Log saqlash
      db.educo_db_sms_logs = db.educo_db_sms_logs || [];
      db.educo_db_sms_logs.unshift({
        id: `log-${Date.now()}`,
        queue_id: currentItem.id,
        recipient_phone: `+${cleanPhone}`,
        recipient_name: recipientName,
        message_text: messageText,
        status: 'sent',
        tracking_id: jobId,
        sent_at: nowIso,
      });

      saveDb(db);
      pushQueueToCloud().catch(() => {});
      console.log(`[SMS Navbat] ✅ Yuborildi va tasdiqlandi: +${cleanPhone}`);

      if (adminNote?.result?.message_id) {
        await tg('editMessageText', {
          chat_id: targetChatId,
          message_id: adminNote.result.message_id,
          text:
            `✅ <b>SMS Muvaffaqiyatli Yetkazildi!</b>\n\n` +
            `👤 <b>Qabul qiluvchi:</b> ${recipientName}\n` +
            `📱 <b>Telefon:</b> +${cleanPhone}\n` +
            `💬 <b>Xabar:</b> <i>"${messageText}"</i>\n` +
            `🕒 <b>Vaqt:</b> ${new Date().toLocaleTimeString('uz-UZ')}\n` +
            `📶 <b>Holat:</b> ${statusResult.state === 'Delivered' ? 'Yetkazildi (Delivered)' : 'Yuborildi (Sent)'}`,
          parse_mode: 'HTML',
        });
      }

      // Xavfsiz oraliq: SIM-karta bloklanmasligi uchun 3 soniya tanaffus
      await sleep(3000);
    } else if (statusResult && statusResult.state === 'Failed') {
      // Telefonda rad etildi
      const errReason = statusResult?.recipients?.[0]?.error || 'Telefonda jo‘natish rad etildi';
      currentItem.status = 'failed';
      currentItem.error_message = errReason;
      saveDb(db);
      pushQueueToCloud().catch(() => {});
      console.warn(`[SMS Navbat] ❌ Yuborilmadi: ${errReason} (+${cleanPhone})`);

      if (adminNote?.result?.message_id) {
        await tg('editMessageText', {
          chat_id: targetChatId,
          message_id: adminNote.result.message_id,
          text: `❌ <b>Telefon yubora olmadi:</b>\n📱 +${cleanPhone} (${recipientName})\n⚠️ Sabab: ${errReason}`,
          parse_mode: 'HTML',
        });
      } else {
        await tg('sendMessage', {
          chat_id: ADMIN_IDS[0] || '1594150529',
          text: `❌ <b>SMS Yuborilmadi:</b>\n📱 +${cleanPhone} (${recipientName})\n⚠️ Sabab: ${errReason}`,
          parse_mode: 'HTML',
        });
      }
      await sleep(2500);
    } else {
      // Serverga qabul qilindi, telefon fonda yubormoqda
      currentItem.status = 'sent';
      currentItem.sent_at = nowIso;
      currentItem.error_message = null;
      currentItem.admin_message_id = adminNote?.result?.message_id;
      currentItem.admin_chat_id = targetChatId;

      db.educo_db_sms_logs = db.educo_db_sms_logs || [];
      db.educo_db_sms_logs.unshift({
        id: `log-${Date.now()}`,
        queue_id: currentItem.id,
        recipient_phone: `+${cleanPhone}`,
        recipient_name: recipientName,
        message_text: messageText,
        status: 'sent',
        tracking_id: jobId,
        sent_at: nowIso,
      });

      saveDb(db);
      console.log(`[SMS Navbat] ⏳ Xabar telefon navbatiga topshirildi: +${cleanPhone}`);

      if (adminNote?.result?.message_id) {
        const devStatus = await checkDeviceStatus().catch(() => null);
        const offlineNote =
          devStatus && !devStatus.online
            ? `\n\n⚠️ <b>Planshet internetdan uzilgan (${devStatus.diffMinutes} daqiqa oldin).</b> Planshetni yoqing va SMSGate ilovasini tekshiring!`
            : `\n\n<i>Telefondagi ilova orqali yuborilmoqda.</i>`;

        await tg('editMessageText', {
          chat_id: targetChatId,
          message_id: adminNote.result.message_id,
          text:
            `⏳ <b>Xabar telefon navbatiga topshirildi:</b>\n` +
            `📱 +${cleanPhone} (${recipientName})\n` +
            `💬 <i>"${messageText}"</i>` +
            offlineNote,
          parse_mode: 'HTML',
        });
      }
      await sleep(3000);
    }

    await sleep(2500);
  } catch (err) {
    console.error('[SMS Navbat Xatosi]', err.message);
  } finally {
    isQueueProcessing = false;
  }
}

// ==============================================================================
// 2. QARZDORLARNI TAHLIL QILISH VA NAVBATGA QO'YISH
// ==============================================================================
async function populateDebtorsToQueue() {
  try {
    await syncCloudStore();
    const db = getDb();
    const settings = db.educo_db_sms_settings || {};
    const debtorSmsEnabled = Boolean(settings.debtor_sms_enabled);
    const debtorStartDate = settings.debtor_sms_start_date || '2026-12-01';
    const todayStr = new Date().toISOString().split('T')[0];
    const dateReached = todayStr >= debtorStartDate;

    // Tugma yoqilmagan yoki belgilangan sana hali kelmagan bo'lsa, qat'iy 0 qaytariladi!
    if (!debtorSmsEnabled || !dateReached) {
      return 0;
    }

    const students = (db.educo_db_users || []).filter((u) => u.role === 'student' && u.is_active !== false);
    const groups = db.educo_db_groups || [];
    const payments = db.educo_db_tuition_payments || db.educo_db_payments || [];
    const queue = db.educo_db_sms_queue || [];

    const now = new Date();
    const currentPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let addedCount = 0;

    for (const st of students) {
      const studentGroups = groups.filter((g) =>
        Array.isArray(g.student_ids) && g.student_ids.includes(st.id)
      );
      if (studentGroups.length === 0) continue;

      for (const grp of studentGroups) {
        const monthlyFee = Number(grp.monthly_fee || grp.price || 1200000);
        const studentPayments = payments
          .filter((p) => p.student_id === st.id && (p.group_id === grp.id || !p.group_id))
          .reduce((sum, p) => sum + Number(p.amount || 0), 0);

        const debt = monthlyFee - studentPayments;
        if (debt > 0) {
          const idempotencyKey = `sms-bill-${st.id}-${grp.id}-${currentPeriod}`;
          const exists = queue.some((q) => q.idempotency_key === idempotencyKey && q.status !== 'failed' && q.status !== 'cancelled');
          if (exists) continue;

          // Ota-ona telefon raqamiga ustuvorlik beriladi
          let targetPhone = st.father_phone || st.mother_phone || st.phone;
          if (!targetPhone) continue;

          let cleanPhone = targetPhone.replace(/\D/g, '');
          if (cleanPhone.length === 9) cleanPhone = '998' + cleanPhone;

          const sName = `${st.first_name || ''} ${st.last_name || ''}`.trim() || st.fullName || 'Talaba';
          const isMother = !st.father_phone && Boolean(st.mother_phone);
          const pLabel = isMother ? 'Onasi' : 'Otasi';
          const pGreeting = isMother
            ? `Hurmatli ona${st.mother_name ? ' (' + st.mother_name + ')' : ''}!`
            : `Hurmatli ota${st.father_name ? ' (' + st.father_name + ')' : ''}!`;
          const uzMonths = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
          const currentMonthName = uzMonths[now.getMonth()];
          const formattedDebt = new Intl.NumberFormat('uz-UZ').format(debt) + " so'm";
          const msg = `${pGreeting} Farzandingiz ${sName}ning «${grp.name}» kursi bo‘yicha ${currentMonthName} oyi to‘lovini amalga oshirishingizni so‘raymiz. To‘lov summasi: ${formattedDebt}. Karta: 5614682219926005 (Olimxo’jiyev Abbosxon). EDUCO o‘quv markazi.`;

          queue.push({
            id: `sms-deb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            student_id: st.id,
            recipient_phone: '+' + cleanPhone,
            recipient_name: `${sName} (${pLabel})`,
            recipient_type: 'parent',
            message_text: msg,
            amount_due: debt,
            course_name: grp.name,
            status: 'pending',
            attempts: 0,
            max_attempts: 3,
            idempotency_key: idempotencyKey,
            created_at: new Date().toISOString(),
            queued_at: new Date().toISOString(),
          });
          addedCount++;
        }
      }
    }

    if (addedCount > 0) {
      db.educo_db_sms_queue = queue;
      saveDb(db);
    }
    return addedCount;
  } catch (err) {
    console.error('[populateDebtorsToQueue error]', err.message);
    return 0;
  }
}

// ==============================================================================
// 3. TELEGRAM BOT BUYRUQLARI VA XABAR ISHLOVCHISI
// ==============================================================================
const HELP_TEXT =
  `🤖 <b>EDUCO LMS SMS & Telegram Boti</b>\n\n` +
  `Ushbu bot LMS tizimidagi SMS xabarlarni (Davomat, Qarzdorlar, Eslatmalar) telefoningiz orqali ketma-ket yuborilishini boshqaradi.\n\n` +
  `<b>📋 Asosiy Buyruqlar:</b>\n` +
  `• <b>/status</b> — Navbat va SMS shlyuz (telefon) holatini ko‘rish\n` +
  `• <b>/queue</b> — Navbatdagi kutilayotgan SMSlar ro‘yxati\n` +
  `• <b>/debtors</b> — Qarzdorlarni tekshirish va navbatga qo‘shish\n` +
  `• <b>/retry</b> — Xatolik tufayli to‘xtagan barcha SMSlarni qayta yuborish\n` +
  `• <b>/id</b> — Sizning Telegram ID ingizni ko‘rish\n\n` +
  `<b>📲 To‘g‘ridan-to‘g‘ri SMS yuborish:</b>\n` +
  `<i>+998901234567 Salom, dars soat 14:00 da boshlanadi</i>`;

async function handleTelegramMessage(msg) {
  const chatId = msg.chat.id;
  const uid = String(msg.from.id);
  const text = (msg.text || '').trim();
  const reply = (t) => tg('sendMessage', { chat_id: chatId, text: t, parse_mode: 'HTML' });

  if (text === '/id') return reply(`Sizning Telegram ID: <code>${uid}</code>`);

  if (!ADMIN_IDS.includes(uid)) {
    return reply(`⛔ <b>Ruxsat yo‘q!</b>\nSizning ID: <code>${uid}</code>\nBot egasi ushbu ID ni sozlamalarga kiritishi kerak.`);
  }

  if (text.startsWith('/start') || text === '/help') {
    return reply(HELP_TEXT);
  }

  // 1. STATUS BUYRUG'I
  if (text === '/status') {
    const devStatus = await checkDeviceStatus();
    const db = getDb();
    const queue = db.educo_db_sms_queue || [];
    const pendingCount = queue.filter((q) => q.status === 'pending').length;
    const processingCount = queue.filter((q) => q.status === 'processing').length;
    const sentToday = queue.filter((q) => {
      if (q.status !== 'sent' || !q.sent_at) return false;
      return new Date(q.sent_at).toDateString() === new Date().toDateString();
    }).length;
    const failedCount = queue.filter((q) => q.status === 'failed').length;

    const deviceIndicator = devStatus.online
      ? `🟢 Online (${devStatus.name})`
      : `🔴 Offline (${devStatus.diffMinutes} daqiqa oldin)`;

    return reply(
      `📊 <b>EDUCO LMS SMS Holati:</b>\n\n` +
      `📱 <b>Telefon:</b> ${deviceIndicator}\n` +
      `⏳ <b>Navbatda kutilayotgan:</b> ${pendingCount} ta\n` +
      `🔄 <b>Hozir yuborilayotgan:</b> ${processingCount} ta\n` +
      `✅ <b>Bugun yuborilgan:</b> ${sentToday} ta\n` +
      `❌ <b>Xatolik bergan:</b> ${failedCount} ta\n\n` +
      (devStatus.online
        ? `<i>SMSlar navbat bilan bittalab yuborilmoqda.</i>`
        : `⚠️ <b>Telefon aloqada emas!</b> Iltimos, telefonda "SMS Gateway" ilovasini oching.`)
    );
  }

  // 2. QUEUE BUYRUG'I
  if (text === '/queue') {
    const db = getDb();
    const queue = db.educo_db_sms_queue || [];
    const pendingItems = queue.filter((q) => q.status === 'pending');

    if (pendingItems.length === 0) {
      return reply('✅ <b>Hozirda SMS navbati bo‘sh.</b> Barcha xabarlar yuborilgan!');
    }

    let report = `📋 <b>Navbatdagi SMSlar (${pendingItems.length} ta):</b>\n\n`;
    pendingItems.slice(0, 8).forEach((item, idx) => {
      report +=
        `<b>${idx + 1}.</b> ${item.recipient_name || 'Noma‘lum'}\n` +
        `📱 ${item.recipient_phone}\n` +
        `💬 <i>"${item.message_text.slice(0, 45)}..."</i>\n\n`;
    });

    if (pendingItems.length > 8) {
      report += `<i>...va yana ${pendingItems.length - 8} ta xabar kutmoqda.</i>`;
    }

    return reply(report);
  }

  // 3. DEBTORS BUYRUG'I
  if (text === '/debtors') {
    const db = getDb();
    const settings = db.educo_db_sms_settings || {};
    const debtorSmsEnabled = Boolean(settings.debtor_sms_enabled);
    const debtorStartDate = settings.debtor_sms_start_date || '2026-12-01';
    const todayStr = new Date().toISOString().split('T')[0];
    const dateReached = todayStr >= debtorStartDate;

    if (!debtorSmsEnabled) {
      return reply(
        '⚠️ <b>Qarzdorlarga to‘lov SMS yuborish hozir O‘CHIRILGAN!</b>\n\n' +
        'Ota-onalarga to‘lov eslatmalari bormasligi uchun tizim himoyalangan.\n' +
        'Yoqish uchun EDUCO LMS ning <b>SMS Eslatmalar</b> bo‘limidagi <b>"Qarzdorlarga to‘lov SMS eslatmasi"</b> tugmasini <b>ON</b> qiling.'
      );
    }

    if (!dateReached) {
      return reply(
        `⏳ <b>Belgilangan boshlanish sanasi hali kelmadi!</b>\n\n` +
        `SMS yuborish <b>${debtorStartDate}</b> sanasida boshlanadi. Bugun: <b>${todayStr}</b>.`
      );
    }

    const added = populateDebtorsToQueue();
    if (added === 0) {
      return reply('✅ <b>Barcha qarzdor ota-onalar allaqachon navbatga olingan yoki qarzdorlar yo‘q.</b>');
    }
    return reply(`🔔 <b>Qarzdorlar tahlili:</b> ${added} ta qarzdor ota-onaga SMS navbatga qo‘shildi va ketma-ket yuborilmoqda!`);
  }

  // 4. RETRY BUYRUG'I
  if (text === '/retry') {
    const db = getDb();
    const queue = db.educo_db_sms_queue || [];
    let count = 0;
    queue.forEach((item) => {
      if (item.status === 'failed') {
        item.status = 'pending';
        item.attempts = 0;
        item.error_message = null;
        count++;
      }
    });
    saveDb(db);
    return reply(`🔄 <b>${count} ta to‘xtagan SMS qayta navbatga qo‘yildi!</b>`);
  }

  // 5. TO'G'RIDAN-TO'G'RI SMS YUBORISH
  const p = parsePhoneAndText(text);
  if (p.error) {
    return reply(`❌ ${p.error}\n\nQo‘llanma uchun /help buyrug‘ini bosing.`);
  }

  const db = getDb();
  db.educo_db_sms_queue = db.educo_db_sms_queue || [];
  db.educo_db_sms_queue.push({
    id: `sms-manual-${Date.now()}`,
    recipient_phone: '+' + p.phone,
    recipient_name: 'Telegram orqali yozilgan',
    recipient_type: 'manual',
    source_chat_id: chatId,
    message_text: p.text,
    status: 'pending',
    attempts: 0,
    max_attempts: 3,
    created_at: new Date().toISOString(),
    queued_at: new Date().toISOString(),
  });
  saveDb(db);

  return reply(
    `📥 <b>Xabar SMS navbatiga qo‘shildi!</b>\n` +
    `📱 <b>Raqam:</b> +${p.phone}\n` +
    `💬 <b>Matn:</b> "${p.text}"\n\n` +
    `<i>Ushbu xabar navbat tartibida telefonga uzatiladi.</i>`
  );
}

// ==============================================================================
// 4. ASOSIY ISHGA TUSHIRISH (MAIN)
// ==============================================================================
async function main() {
  await acquireSingletonLock();

  console.log('====================================================');
  console.log('🚀 EDUCO LMS Telegram Botlar & SMS Xizmati');
  console.log(`📱 SMS Gateway: ${SMS_USER} (${SMS_API})`);
  console.log(`🤖 Bot 1: @EcommerceDatabot (Tezkor SMS Boti)`);
  console.log(`🤖 Bot 2: @EducoLms_Bot (Davomat, Baholar va LMS Boti)`);
  console.log('====================================================');

  // Telefon holatini konsolda orqa fonda tekshirish
  checkDeviceStatus()
    .then((initialDev) => {
      console.log(`[SMS Gateway] 📱 Ulanish: ${initialDev.name || 'Android Gateway'} (Faol)`);
    })
    .catch(() => {});

  // 1. KETMA-KET SMS NAVBATINI TEKSHIRIB TURISH (har 3 soniyada)
  setInterval(() => {
    processSequentialQueue().catch((e) => console.error('[Queue Interval Error]', e.message));
  }, 3000);

  // 1.1 Fondagi xabarlarning yetkazilganlik (Delivered) holatini tekshirib turish (har 10 soniyada)
  setInterval(() => {
    checkPendingDeliveries().catch((e) => console.error('[Delivery Check Error]', e.message));
  }, 10000);

  // Dastlabki navbat tekshiruvi
  processSequentialQueue();

  // 2. @EducoLms_Bot (LMS Ko'p Rolli Telegram Boti) ni parallel ishga tushirish!
  let lmsBotChild = null;
  const lmsBotScript = path.resolve(__dirname, 'scripts', 'telegram-bot.js');

  function startLmsBot() {
    if (!fs.existsSync(lmsBotScript) || process.env.NO_LMS_BOT) return;

    console.log('🚀 [EducoLms_Bot] @EducoLms_Bot xizmati parallel ishga tushirilmoqda...');
    lmsBotChild = spawn(process.execPath, [lmsBotScript], {
      stdio: 'inherit',
      cwd: __dirname,
      env: { ...process.env, EDUCO_SPAWNED_BY_BOTJS: '1' },
    });

    lmsBotChild.on('error', (err) => {
      console.error('❌ [@EducoLms_Bot Xatosi]:', err.message);
    });

    lmsBotChild.on('exit', (code, signal) => {
      if (signal === 'SIGINT' || signal === 'SIGTERM') return;
      console.warn(`⚠️ [@EducoLms_Bot] Jarayon to‘xtadi (kod: ${code}). 3 soniyada qayta ishga tushiriladi...`);
      setTimeout(startLmsBot, 3000);
    });
  }

  startLmsBot();

  const cleanup = () => {
    if (lmsBotChild && !lmsBotChild.killed) {
      try {
        lmsBotChild.kill('SIGINT');
      } catch (_) {}
    }
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  process.on('exit', cleanup);

  // 3. TELEGRAMDAN XABARLARNI OLISH (LONG POLLING - @EcommerceDatabot)
  console.log('✅ [@EcommerceDatabot] Yangi toza token orqali tinglanmoqda (Long Polling)...');
  let offset = 0;
  while (true) {
    try {
      const res = await tg('getUpdates', { offset, timeout: 30, allowed_updates: ['message'] });
      if (!res.ok) {
        await sleep(3000);
        continue;
      }
      for (const u of res.result || []) {
        offset = u.update_id + 1;
        if (u.message && u.message.text) {
          handleTelegramMessage(u.message).catch((e) => console.error('[Handle Message Error]', e.message));
        }
      }
    } catch (e) {
      await sleep(3000);
    }
  }
}

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  main();
}
