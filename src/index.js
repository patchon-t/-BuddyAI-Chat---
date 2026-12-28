import { BUDDIES, findBuddy } from './buddies.js';
import {
  createBuddy, deleteBuddy, getBuddy, getEditable, listBuddies, listReports, publicBuddy, reportBuddy,
  saveImage, serveImage, setBuddyStatus, updateBuddy,
  listPendingBuddies, discardDraft, loadBuddyRow, MAX_SIDE_CHARACTERS, ownRow, chatBuddy, chatBuddyRow,
} from './lab.js';
import {
  beginModelUpload, cancelRequest, deleteStage, finishModelUpload, getAdminStage, getOwnerStage, getPublicStage, listStageRequests, putModelPart,
  removeModel, saveRequest, serveModelPart, setRequestStatus, verified3dIds,
} from './stage.js';
import { coreFromRow, loadCore, loadCoreRow, refreshCore } from './character.js';
import { LEVELS, buildSystemPrompt, fillVars, formatReminder, repairPrompt, retryNote, regenNote, continueNote, REGEN_STYLES } from './prompt.js';
import { activeModel, aiFailureReport, chatTemperature, chatWithFallback, configuredProviders, estimateTokens, loadAiState } from './providers.js';
import { asksByDesign, endsWithQuestion, isRiddleTalk, playerWantsRiddles, riddlesByDesign } from './questions.js';
import { FOREIGN_SLIP, REL_MAX, foreignCount, allowsForeign, check, extractRel, forceFormat, hasForeignScript, isOutOfCharacter, isSafetyMessage, isTooShort, isUnwantedTimeSkip, normalize, relTag, statusLineOf, statusTemplate, ensureStatusLine, stripForeign, stripTimeSkip, thirdPersonActions, tidyCommas, commaStream } from './format.js';
import { batchReads, ensureSchema, isTransientDb, newId, now } from './db.js';
import {
  BOND_LEVELS, BADGES, COUNT_PER_WINDOW, addBond, bondChange, badgeFor, bondPromptSection, bondView, countChat, getBond, getBonds,
  getChatCounts, nextBadge, scoreMessage,
} from './progress.js';
import {
  ARCADE_REWARD_PER_DAY, CHECKIN_REWARDS, GIFTS, GIFTS_PER_DAY, addCoins, arcadeReward, buyGift, checkIn, coinHistory, findGift, getWallet,
  playRps,
} from './economy.js';
import { answerQuizRound, newQuizRound } from './quiz.js';
import { adjustCoins, coinLog, listWallets } from './admin-coins.js';
import { peekStatus, peekWallet, suggestReplies, suggestStatus, walletHistory } from './buddy-extras.js';
import { adminDecide, adminTopups, cancelOrder, createOrder, orderQr, premiumConfigured, submitSlip, testPayOrder, testSlip, topupConfig, topupInfo } from './topup.js';
import { PERK_DAILY, PERK_THEMES, adminSetPerks, getPerks, hasPremiumModel, setPerkTheme } from './perks.js';
import { SHORTCUT_EXAMPLES, SHORTCUT_MAX, createBug, createShortcut, deleteBug, deleteShortcut, listBugs, listShortcuts, reportMessage, setBugStatus, updateShortcut } from './extras.js';
import { donateConfig, donateQrSvg } from './donate.js';
import { adStatus, adsConfig, adsTxt, claimAd, startAd } from './ads.js';
import { admobConfig, handleSsv, isRealUnit } from './admob.js';
import { canRewind, forgetFacts, loadActiveFacts, loadFacts, loadMemory, memoryReminder, memorySection, rewindMemory, updateMemory } from './memory.js';
import { ACTIVITIES, GAMES, GAMES_PER_DAY, LETTER_MAX, MYSTERY_QUESTIONS, listSessions, loadSession, playGame, sessionView, startGame } from './arcade.js';
import { DREAM_FREE_TURNS, DREAM_SCENES, DREAM_TURN_COST } from './dream.js';
import { BIO_MAX, PROFILE_BANNERS, PROFILE_COLORS, PROFILE_FRAMES, PROFILE_LIMITS, REVIEW_MAX, deleteReview, getLikeCounts, getMyLikes, getProfile, getProfileRow, getRatings, leaderboard, listReportedReviews, listReviews, loadReview, reportReview, restoreReview, saveReview, searchUsers, toggleLike, updateProfile } from './community.js';
import { PERSONA_LIMITS, PERSONA_MAX, activatePersona, createPersona, deletePersona, getActivePersona, listPersonas, personaSection, playerName, updatePersona } from './personas.js';
import { ANN_LIMITS, createAnnouncement, deleteAnnouncement, listActive, listAll, setAnnouncementActive } from './announce.js';
import { MAX_PROMPT_LEN, canEditBuddy, isAdmin, listPrompts, loadPrompts, savePrompt } from './prompts-store.js';
import { finishGoogleLogin, googleEnabled, googleMissing, isPreload, redeemAppLogin, startGoogleLogin } from './google.js';
import { deleteAccount } from './delete-account.js';
import { addAccount, cookiesForLogin, deviceUserIds, jsonWithCookies, listAccounts, logoutCookies, removeAccount, switchAccount } from './accounts.js';
import {
  checkInviteActivity, createGiftCode, creatorPromoWindow, creatorRewardView, creatorStats, deleteGiftCode, inviteInfo, listGiftCodes, payCreatorRewards, recordChatter,
  redeemCode, setGiftCodeActive,
} from './rewards.js';
import { getSettings, saveSettings } from './settings.js';
import {
  changePassword, clearCookie, createSession, currentUser, login, logout, register, sessionCookie,
} from './auth.js';

const MAX_HISTORY = 16;          // ส่งให้ AI เฉพาะข้อความล่าสุด ส่วนที่เก่ากว่านี้ระบบความจำสรุปไว้ให้แล้ว
const HISTORY_TOKENS = 4000;     // งบ token ของประวัติแชทต่อครั้ง (ภาษาไทยกิน token เยอะ ส่งยาวเกินจะเปลืองโควตา)
const REPLY_MAX_TOKENS = 1400;     // คำตอบ 12 บรรทัดใช้ราว 400–600 token ที่เหลือเผื่อโมเดลคิด (Groq นับที่เผื่อไว้รวมกับโควตาต่อนาทีด้วย)
const MAX_MESSAGE_LEN = 2000;
const MAX_EDIT_LEN = 6000;         // แก้คำตอบของบัดดี้ได้ยาวสุดเท่านี้
const MAX_BULK_DELETE = 200;       // ลบหลายข้อความพร้อมกันได้ครั้งละไม่เกินเท่านี้
const DEFAULT_DAILY_LIMIT = 300; // จำนวนข้อความต่อผู้ใช้ต่อ 24 ชม. (กันโควตา AI หมด)

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      let res;
      try {
        res = await handleApi(request, env, url, ctx);
      } catch (err) {
        let e = err;
        if (!e.status) {
          console.error(e);
          // ฐานข้อมูลสะดุดชั่วคราว: 503 ทำให้หน้าเว็บลองโหลดใหม่เอง (500 จะถือว่าพังจริง)
          if (isTransientDb(e)) e = Object.assign(httpError(503, 'เซิร์ฟเวอร์สะดุดชั่วคราว ลองใหม่อีกครั้ง'), { code: 'db_busy', retryAfter: 2 });
        }
        res = json(errorBody(e), e.status || 500, e.status === 503 && e.retryAfter ? { 'Retry-After': String(e.retryAfter) } : {});
      }
      // เลขรุ่นของแอป (เวลาที่ deploy): หน้าเว็บที่เปิดค้างไว้จะได้รู้ว่ามีรุ่นใหม่แล้ว
      const version = appVersion(env);
      if (version) { try { res.headers.set('X-App-Version', String(version)); } catch { /* คำตอบแบบเปลี่ยนหน้า แก้ header ไม่ได้ */ } }
      return res;
    }
    if (url.pathname === '/ads.txt' || url.pathname === '/app-ads.txt') {
      const txt = adsTxt(env);
      return new Response(txt || 'not found\n', { status: txt ? 200 : 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
    }
    return env.ASSETS.fetch(request);
  },
};

// เวลา (มิลลิวินาที) ที่รุ่นนี้ถูก deploy · 0 = ไม่รู้ (เครื่องทดสอบ)
const appVersion = (env) => Date.parse(env.CF_VERSION_METADATA?.timestamp || '') || 0;

function errorBody(e) {
  return {
    error: e.status ? e.message : 'เซิร์ฟเวอร์ผิดพลาด ลองใหม่อีกครั้ง',
    ...(e.status && e.code ? { code: e.code } : {}),
    ...(e.status && e.retryAfter ? { retryAfter: e.retryAfter } : {}),
  };
}

const CHAT_PATH = /^\/api\/chats\/([a-f0-9]{24})(\/messages|\/regenerate|\/continue|\/gift|\/wallet|\/suggest|\/memory|\/memory\/forget|\/report|\/messages\/delete|\/messages\/(\d{1,15}))?$/;

async function handleApi(request, env, url, ctx) {
  const path = url.pathname;
  const method = request.method;
  // งานที่ทำต่อหลังส่งคำตอบให้ผู้เล่นแล้ว (เช่น จดความจำ) ผู้เล่นไม่ต้องรอ
  const bg = ctx?.waitUntil ? (p) => ctx.waitUntil(p) : null;

  // กันเว็บอื่นส่งคำขอแทนผู้ใช้ (CSRF)
  if (method !== 'GET') {
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== url.host) throw httpError(403, 'ไม่อนุญาต');
  }

  // ---------- ไม่ต้องใช้ฐานข้อมูล ----------
  if (path === '/api/status' && method === 'GET') {
    const providers = configuredProviders(env).map((p) => ({ id: p.id, name: p.name, model: activeModel(p) }));
    return json({ providers, demo: providers.length === 0, database: !!env.DB, googleLogin: googleEnabled(env), googleMissing: googleMissing(env), ads: adsConfig(env), admob: admobConfig(env, url.searchParams.get('admob')), donate: donateConfig(env), topup: topupConfig(env) });
  }

  // เซิร์ฟเวอร์และฐานข้อมูลพร้อมใช้ไหม: หน้าแจ้งเตือนถามซ้ำที่นี่จนกว่าจะพร้อม แล้วค่อยพาผู้เล่นกลับเข้าแอป
  if (path === '/api/health' && method === 'GET') {
    if (env.DB) {
      await ensureSchema(env.DB);
      await env.DB.prepare('SELECT 1').first();
    }
    const version = appVersion(env);
    return json({ ok: true, database: !!env.DB, version, age: version ? Math.max(0, Math.round((Date.now() - version) / 1000)) : null });
  }

  // QR พร้อมเพย์สำหรับบริจาค (ไม่ต้องล็อกอิน)
  if (path === '/api/donate/qr' && method === 'GET') {
    return new Response(donateQrSvg(env, url.searchParams.get('amount')), {
      headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  // ---------- บัญชีผู้ใช้ ----------
  const db = env.DB;
  await ensureSchema(db);

  const imageMatch = path.match(/^\/api\/images\/([a-f0-9]{24})$/);
  if (imageMatch && method === 'GET') return serveImage(db, imageMatch[1], request, bg);

  // Google AdMob แจ้งว่าดูโฆษณาในแอปจบแล้ว (ตรวจลายเซ็น ไม่ใช้การล็อกอิน)
  if (path === '/api/ads/ssv' && method === 'GET') return handleSsv(db, env, url);

  if (path.startsWith('/api/auth/google') && isPreload(request)) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  if (path === '/api/auth/google' && method === 'GET') return startGoogleLogin(request, env);
  if (path === '/api/auth/google/callback' && method === 'GET') return finishGoogleLogin(request, env, db);

  if (path === '/api/auth/app-login' && method === 'POST') {
    const userId = await redeemAppLogin(db, await readJson(request));
    const token = await createSession(db, userId);
    return jsonWithCookies({ user: await userView(db, userId) }, await cookiesForLogin(db, request, token, userId));
  }
  if (path === '/api/auth/register' && method === 'POST') {
    const body = await readJson(request);
    const userId = await register(db, body);
    const token = await createSession(db, userId);
    return jsonWithCookies({ user: await userView(db, userId) }, await cookiesForLogin(db, request, token, userId), 201);
  }
  if (path === '/api/auth/login' && method === 'POST') {
    const body = await readJson(request);
    const userId = await login(db, body);
    const token = await createSession(db, userId);
    return jsonWithCookies({ user: await userView(db, userId) }, await cookiesForLogin(db, request, token, userId));
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    const body = await readJson(request).catch(() => ({}));
    const { next, cookies } = await logoutCookies(db, request, !!body?.all);
    return jsonWithCookies({ ok: true, user: next ? await userView(db, next) : null }, cookies);
  }

  // ---------- หลายบัญชีในเครื่องเดียว ----------
  if (path === '/api/accounts' && method === 'GET') {
    const { accounts, max, cookies } = await listAccounts(db, request);
    return jsonWithCookies({ accounts, max }, cookies);
  }
  if (path === '/api/accounts/switch' && method === 'POST') {
    const body = await readJson(request);
    const { userId, cookies } = await switchAccount(db, request, body.username);
    return jsonWithCookies({ user: await userView(db, userId) }, cookies);
  }
  if (path === '/api/accounts/add' && method === 'POST') {
    return jsonWithCookies({ ok: true }, await addAccount(db, request));
  }
  if (path === '/api/accounts/remove' && method === 'POST') {
    const body = await readJson(request);
    return jsonWithCookies({ ok: true }, await removeAccount(db, request, body.username));
  }

  // ผู้ใช้ แชท และบัดดี้ของแชท อ่านพร้อมกันรอบเดียว (สิทธิ์เข้าดูแชทตรวจด้านล่างหลังรู้ว่าเป็นใคร)
  const chatMatch = path.match(CHAT_PATH);
  const reads = batchReads(db);
  const [user, chatRow, chatBuddyData] = await Promise.all([
    currentUser(reads, request),
    chatMatch ? reads.prepare('SELECT * FROM chats WHERE id = ?').bind(chatMatch[1]).first() : null,
    chatMatch ? chatBuddyRow(reads, chatMatch[1]) : null,
    chatMatch ? getSettings(reads) : null,
  ]);

  // ประกาศจากผู้พัฒนา (ทุกคนเห็น ไม่ต้องล็อกอิน)
  if (path === '/api/announcements' && method === 'GET') {
    return json({ announcements: await listActive(db) });
  }

  if (path === '/api/me' && method === 'GET') {
    if (!user) return json({ user: null });
    const [wallet, perks, settings] = await Promise.all([getWallet(reads, user.id), getPerks(reads, user.id), getSettings(reads)]);
    return json({ user: { ...toUserView(user), isAdmin: isAdmin(env, user), wallet, perks, special: specialInfo(env, settings, perks) } });
  }

  // บัดดี้ของระบบ + บัดดี้สาธารณะที่ผู้ใช้ปั้น + บัดดี้ของฉัน (ดูได้โดยไม่ต้องล็อกอิน)
  if (path === '/api/buddies' && method === 'GET') {
    const buddies = await listBuddies(db, env, user);
    const ids = buddies.map((b) => b.id);
    const mineIds = buddies.filter((b) => b.mine && b.userMade).map((b) => b.id);
    // creatorStats ต้องใช้ db ไม่ใช่ reads: มันสร้างแถวตัวนับให้บัดดี้ใหม่ และจดวันเริ่มแคมเปญ (reads เขียนไม่ได้)
    const [counts, bonds, likes, ratings, myLikes, earnings, settings, v3d] = await Promise.all([
      getChatCounts(reads, ids), user ? getBonds(reads, user.id) : {}, getLikeCounts(reads, ids), getRatings(reads, ids), getMyLikes(reads, user?.id),
      mineIds.length ? creatorStats(db, mineIds, user.id) : {}, getSettings(reads), verified3dIds(reads),
    ]);
    const promoWindow = mineIds.length ? await creatorPromoWindow(db, settings) : null;
    return json({
      buddies: buddies.map((b) => {
        const chats = counts[b.id] || 0;
        // ผู้ปั้นเห็นจำนวนคนที่คุยกับบัดดี้ตัวเอง และรางวัลครีเอเตอร์ (ได้แล้ว ค้างจ่าย ขั้นถัดไป โปร)
        const creator = b.mine && b.userMade ? { creatorReward: creatorRewardView(settings, promoWindow, earnings[b.id]) } : {};
        return {
          ...b, chats, badge: badgeFor(chats), next: b.mine ? nextBadge(chats) : undefined, bond: user ? bonds[b.id] || bondView(0) : undefined,
          likes: likes[b.id] || 0, liked: myLikes.has(b.id), rating: ratings[b.id] || null, ...creator,
          // ติ๊กฟ้า: ตัวละคร 3D ของบัดดี้ตัวนี้ผ่านการตรวจของแอดมินแล้ว
          verified3d: v3d.has(b.id),
        };
      }),
    });
  }

  // ---------- เฟส 8: ชุมชน (ดูได้โดยไม่ต้องล็อกอิน) ----------
  const loader = (id) => getBuddy(db, env, user, id);
  if (path === '/api/users/search' && method === 'GET') return json({ users: await searchUsers(db, url.searchParams.get('q')) });
  const profileMatch = path.match(/^\/api\/users\/([a-zA-Z0-9_]{3,20})$/);
  if (profileMatch && method === 'GET') {
    const profile = await getProfile(db, user, profileMatch[1], loader);
    if (!profile) throw httpError(404, 'ไม่พบผู้ใช้นี้');
    return json({ profile });
  }
  if (path === '/api/leaderboard' && method === 'GET') return json(await leaderboard(db, loader));
  const socialMatch = path.match(/^\/api\/buddies\/([a-z0-9_]{2,40})\/(reviews|like)$/);
  if (socialMatch && socialMatch[2] === 'reviews' && method === 'GET') {
    const buddy = await loader(socialMatch[1]);
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    return json({ ...(await listReviews(db, user, buddy, isAdmin(env, user))), reviewMax: REVIEW_MAX });
  }

  // โหมดเหมือนฝัน: ไฟล์โมเดล 3D (ผ่านการตรวจแล้วเปิดได้ทุกคน) และตัวละครที่ใช้ในฉาก
  const stageModelMatch = path.match(/^\/api\/stage-models\/([a-f0-9]{24})\/(\d{1,2})$/);
  if (stageModelMatch && method === 'GET') return serveModelPart(env, db, user, stageModelMatch[1], Number(stageModelMatch[2]), request, bg);
  const stageMatch = path.match(/^\/api\/buddies\/([a-z0-9_]{2,40})\/stage$/);
  if (stageMatch && method === 'GET') {
    const buddy = await loader(stageMatch[1]);
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    return json({ stage: await getPublicStage(db, buddy.id) });
  }

  // ตารางระดับความสนิทและรางวัล (ให้หน้าเว็บแสดงคำอธิบาย)
  if (path === '/api/progress/info' && method === 'GET') {
    return json({
      bondLevels: BOND_LEVELS.map(({ guide, ...l }) => l),
      badges: BADGES,
      countPerWindow: COUNT_PER_WINDOW,
    });
  }

  if (!user) throw httpError(401, 'กรุณาเข้าสู่ระบบก่อน');

  if (path === '/api/me' && method === 'PATCH') {
    const body = await readJson(request);
    if (body.displayName !== undefined) {
      const d = String(body.displayName).replace(/[{}<>]/g, '').trim();
      if (d.length < 1 || d.length > 40) throw httpError(400, 'ชื่อที่ใช้ในเรื่องต้องยาว 1–40 ตัวอักษร');
      await db.prepare('UPDATE users SET display_name = ? WHERE id = ?').bind(d, user.id).run();
    }
    if (body.username !== undefined) {
      const u = String(body.username).trim();
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(u)) throw httpError(400, 'ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษ ตัวเลข หรือ _ ยาว 3–20 ตัว');
      const taken = await db.prepare('SELECT id FROM users WHERE username = ?').bind(u).first();
      if (taken && taken.id !== user.id) throw httpError(409, 'ชื่อผู้ใช้นี้มีคนใช้แล้ว');
      await db.prepare('UPDATE users SET username = ? WHERE id = ?').bind(u, user.id).run();
    }
    if (body.level !== undefined) {
      const lv = Number(body.level);
      if (!LEVELS[lv]) throw httpError(400, 'ระดับการคุยไม่ถูกต้อง');
      await db.prepare('UPDATE users SET level = ? WHERE id = ?').bind(lv, user.id).run();
    }
    return json({ user: await userView(db, user.id) });
  }

  if (path === '/api/me/profile' && method === 'GET') {
    return json({ profile: await getProfileRow(db, user.id), bioMax: BIO_MAX, options: { colors: PROFILE_COLORS, banners: PROFILE_BANNERS, frames: PROFILE_FRAMES, limits: PROFILE_LIMITS } });
  }
  if (path === '/api/me/profile' && method === 'PATCH') {
    return json({ profile: await updateProfile(db, env, user, await readJson(request)) });
  }

  // ถูกใจ / รีวิวบัดดี้
  if (socialMatch && method === 'POST') {
    const buddy = await loader(socialMatch[1]);
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    if (socialMatch[2] === 'like') {
      const body = await readJson(request).catch(() => ({}));
      return json(await toggleLike(db, user, buddy, body?.like));
    }
    await saveReview(db, env, user, buddy, await readJson(request));
    return json({ ...(await listReviews(db, user, buddy, isAdmin(env, user))), reviewMax: REVIEW_MAX });
  }
  const reviewMatch = path.match(/^\/api\/reviews\/([a-f0-9]{24})(\/report|\/restore)?$/);
  if (reviewMatch) {
    const review = await loadReview(db, reviewMatch[1]);
    if (!review) throw httpError(404, 'ไม่พบรีวิวนี้');
    const action = reviewMatch[2];
    if (!action && method === 'DELETE') {
      const buddy = await getBuddy(db, env, user, review.buddy_id);
      const allowed = review.user_id === user.id || isAdmin(env, user) || (buddy?.creatorId && buddy.creatorId === user.id);
      if (!allowed) throw httpError(403, 'ลบได้เฉพาะรีวิวของตัวเอง หรือรีวิวในบัดดี้ที่คุณปั้น');
      await deleteReview(db, review.id);
      return json({ ok: true });
    }
    if (action === '/report' && method === 'POST') {
      const body = await readJson(request);
      await reportReview(db, user, review, body.reason);
      return json({ ok: true });
    }
    if (action === '/restore' && method === 'POST') {
      if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
      await restoreReview(db, review.id);
      return json({ ok: true });
    }
  }

  // ลบบัญชีถาวร · ถ้ามีบัญชีอื่นในเครื่องจะสลับไปบัญชีนั้นให้
  if (path === '/api/me/delete' && method === 'POST') {
    await deleteAccount(db, env, user, await readJson(request), request, bg);
    const { next, cookies } = await logoutCookies(db, request, false);
    return jsonWithCookies({ ok: true, user: next ? await userView(db, next) : null }, cookies);
  }
  if (path === '/api/me/password' && method === 'POST') {
    const body = await readJson(request);
    await changePassword(db, user.id, body.oldPassword, body.newPassword);
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(request) });
  }

  // ---------- Buddy Lab ----------
  if (path === '/api/images' && method === 'POST') {
    const body = await readJson(request);
    return json(await saveImage(db, user, body.dataUrl), 201);
  }
  if (path === '/api/lab/buddies' && method === 'POST') {
    const { id, status } = await createBuddy(db, env, user, await readJson(request));
    return json({ buddy: publicBuddy(await getBuddy(db, env, user, id), user), status, draft: status === 'draft' }, 201);
  }
  if (path === '/api/lab/config' && method === 'GET') {
    return json({ maxSideCharacters: MAX_SIDE_CHARACTERS });
  }
  const draftMatch = path.match(/^\/api\/lab\/buddies\/(b_[a-f0-9]{24})\/draft$/);
  if (draftMatch && method === 'DELETE') {
    await discardDraft(db, env, user, draftMatch[1]);
    return json({ buddy: await getEditable(db, env, user, draftMatch[1]) });
  }
  const labMatch = path.match(/^\/api\/lab\/buddies\/(b_[a-f0-9]{24})$/);
  if (labMatch) {
    const id = labMatch[1];
    if (method === 'GET') return json({ buddy: await getEditable(db, env, user, id) });
    if (method === 'PUT') {
      const { status, draft } = await updateBuddy(db, env, user, id, await readJson(request));
      return json({ buddy: publicBuddy(await getBuddy(db, env, user, id), user), status, draft: !!draft });
    }
    if (method === 'DELETE') {
      await deleteBuddy(db, env, user, id);
      await deleteStage(env, db, id).catch((e) => console.error('delete stage', e));
      return json({ ok: true });
    }
  }
  // ตัวละครโหมดเหมือนฝันของบัดดี้ที่ฉันปั้น: โมเดล 3D (VRM) และรูปท่าทาง 2D
  // เจ้าของบัดดี้ส่งรูปตัวละครให้แอดมินทำตัว 3D (โหมดเหมือนฝัน)
  const labStageMatch = path.match(/^\/api\/lab\/buddies\/(b_[a-f0-9]{24})\/stage(\/request)?$/);
  if (labStageMatch) {
    const [, id, part] = labStageMatch;
    await ownRow(db, env, user, id);
    if (!part && method === 'GET') return json({ stage: await getOwnerStage(db, id) });
    if (part && method === 'PUT') return json({ stage: await saveRequest(db, user, id, await readJson(request)) });
    if (part && method === 'DELETE') return json({ stage: await cancelRequest(db, id) });
  }
  const reportMatch = path.match(/^\/api\/buddies\/(b_[a-f0-9]{24})\/report$/);
  if (reportMatch && method === 'POST') {
    const body = await readJson(request);
    await reportBuddy(db, user, reportMatch[1], body.reason);
    return json({ ok: true });
  }
  // ---------- เฟส 5: เหรียญ เช็กอิน ของขวัญ Arcade ----------
  if (path === '/api/shop' && method === 'GET') {
    return json({ gifts: GIFTS, giftsPerDay: GIFTS_PER_DAY, checkinRewards: CHECKIN_REWARDS, arcadePerDay: ARCADE_REWARD_PER_DAY });
  }
  // ดูโฆษณาแลกเหรียญ (แสดงเฉพาะเมื่อแอดมินตั้งค่า ADS_PUBLISHER_ID และ ADS_REWARDED_UNIT แล้ว)
  if (path.startsWith('/api/ads/')) {
    if (!adsConfig(env) && !admobConfig(env)) throw httpError(404, 'ยังไม่เปิดระบบโฆษณา');
    if (path === '/api/ads/status' && method === 'GET') return json(await adStatus(db, user.id));
    if (path === '/api/ads/start' && method === 'POST') {
      const body = await readJson(request).catch(() => ({}));
      const via = body?.via === 'admob' && isRealUnit(env, body.unit) ? 'admob' : ''; // โฆษณาทดสอบไม่มีการยืนยันจาก Google
      return json({ ...(await startAd(db, user.id, via)), ...(await adStatus(db, user.id)) });
    }
    if (path === '/api/ads/claim' && method === 'POST') {
      const body = await readJson(request);
      const out = await claimAd(db, user.id, body.token);
      return json({ ...out, ...(await adStatus(db, user.id)), wallet: await getWallet(db, user.id) });
    }
  }
  // ---------- เติมเหรียญผ่านพร้อมเพย์ + สิทธิ์ Amazing ----------
  if (path === '/api/topup' && method === 'GET') {
    return json({ ...(await topupInfo(db, env, user.id)), themes: PERK_THEMES, perkDaily: PERK_DAILY, wallet: await getWallet(db, user.id) });
  }
  if (path === '/api/topup/orders' && method === 'POST') {
    return json({ order: await createOrder(db, env, user, await readJson(request)) }, 201);
  }
  const orderMatch = path.match(/^\/api\/topup\/orders\/([a-f0-9]{24})(\/qr|\/slip|\/cancel|\/test-pay)$/);
  if (orderMatch) {
    const [, id, act] = orderMatch;
    if (act === '/qr' && method === 'GET') {
      return new Response(await orderQr(db, env, user, id), {
        headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
      });
    }
    if (act === '/slip' && method === 'POST') {
      const body = await readJson(request);
      return json(await submitSlip(db, env, user, id, body.dataUrl));
    }
    if (act === '/test-pay' && method === 'POST') {
      if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
      return json(await testPayOrder(db, user, id));
    }
    if (act === '/cancel' && method === 'POST') {
      await cancelOrder(db, user, id);
      return json({ ok: true });
    }
  }
  if (path === '/api/perks/theme' && method === 'POST') {
    const body = await readJson(request);
    return json({ perks: await setPerkTheme(db, user.id, body.theme) });
  }

  if (path === '/api/checkin' && method === 'POST') {
    const out = await checkIn(db, user.id);
    return json({ ...out, wallet: await getWallet(db, user.id) });
  }

  // ---------- เชิญเพื่อน + บัตรของขวัญ ----------
  if (path === '/api/invite' && method === 'GET') {
    return json({ invite: await inviteInfo(db, user) });
  }
  if (path === '/api/redeem' && method === 'POST') {
    const body = await readJson(request);
    const out = await redeemCode(db, user, body.code, await deviceUserIds(db, request));
    return json({ ...out, wallet: await getWallet(db, user.id) });
  }

  // ลานเกมบัดดี้: เกมเสียเหรียญ
  if (path === '/api/arcade/games' && method === 'GET') {
    return json({
      games: GAMES, activities: ACTIVITIES.map(({ id, name }) => ({ id, name })), perDay: GAMES_PER_DAY, letterMax: LETTER_MAX, mysteryQuestions: MYSTERY_QUESTIONS,
      dreamScenes: DREAM_SCENES.map(({ id, name }) => ({ id, name })), dreamFreeTurns: DREAM_FREE_TURNS, dreamTurnCost: DREAM_TURN_COST,
    });
  }
  if (path === '/api/arcade/start' && method === 'POST') {
    const body = await readJson(request);
    const buddy = await getBuddy(db, env, user, body.buddyId);
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    const { session, finished } = await startGame(db, env, user, buddy, body.game, body);
    const bond = finished ? await addBond(db, user.id, buddy.id, finished) : null;
    return json({ session: sessionView(session), bond, wallet: await getWallet(db, user.id) }, 201);
  }
  // ประวัติเกม + สถิติกับบัดดี้ตัวนี้ และเปิดเกมเดิมดู/เล่นต่อ
  if (path === '/api/arcade/sessions' && method === 'GET') {
    const buddy = await getBuddy(db, env, user, url.searchParams.get('buddyId'));
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    return json(await listSessions(db, user.id, buddy.id));
  }
  const sessionMatch = path.match(/^\/api\/arcade\/session\/([a-f0-9]{24})$/);
  if (sessionMatch && method === 'GET') {
    const s = await loadSession(db, user.id, sessionMatch[1]);
    if (!s) throw httpError(404, 'ไม่พบเกมนี้');
    return json({ session: sessionView(s) });
  }
  const playMatch = path.match(/^\/api\/arcade\/play\/([a-f0-9]{24})$/);
  if (playMatch && method === 'POST') {
    const s = await loadSession(db, user.id, playMatch[1]);
    if (!s) throw httpError(404, 'ไม่พบเกมนี้');
    const buddy = await getBuddy(db, env, user, s.buddyId);
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    const body = await readJson(request);
    const { session, finished } = await playGame(db, env, user, buddy, s, body);
    const bond = finished ? await addBond(db, user.id, buddy.id, finished) : null;
    return json({ session: sessionView(session), bond, wallet: await getWallet(db, user.id) });
  }

  const arcadeMatch = path.match(/^\/api\/arcade\/(rps|quiz)$/);
  if (arcadeMatch) {
    const game = arcadeMatch[1];
    const body = method === 'POST' ? await readJson(request) : {};
    const buddy = await getBuddy(db, env, user, body.buddyId || url.searchParams.get('buddyId'));
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    if (game === 'quiz' && method === 'GET') return json(await newQuizRound(db, env, user, buddy));
    if (method !== 'POST') throw httpError(405, 'ไม่รองรับ');
    const out = game === 'rps'
      ? await playRps(db, user.id, body.pick)
      : await answerQuizRound(db, user, buddy, body.round, body.choice, (c) => arcadeReward(db, user.id, c, `ตอบถูกเกมรู้จัก ${buddy.name}`));
    const bond = out.bond ? await addBond(db, user.id, buddy.id, out.bond) : null;
    return json({ ...out, bond, wallet: await getWallet(db, user.id) });
  }

  // ประวัติเหรียญ (ได้รับ / ใช้ไป)
  if (path === '/api/wallet/history' && method === 'GET') {
    const kind = url.searchParams.get('kind');
    return json({ ...(await coinHistory(db, user.id, kind, url.searchParams.get('before'))), wallet: await getWallet(db, user.id) });
  }

  // ระดับการคุยแยกตามบัดดี้
  if (path === '/api/buddy-levels' && method === 'GET') {
    const { results } = await db.prepare('SELECT buddy_id, level FROM buddy_levels WHERE user_id = ?').bind(user.id).all();
    return json({ levels: Object.fromEntries(results.map((r) => [r.buddy_id, r.level])), defaultLevel: user.level });
  }
  const levelMatch = path.match(/^\/api\/buddies\/([a-z0-9_]{2,40})\/level$/);
  if (levelMatch && method === 'PUT') {
    const buddy = await getBuddy(db, env, user, levelMatch[1]);
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    const body = await readJson(request);
    if (body.level === null) {
      await db.prepare('DELETE FROM buddy_levels WHERE user_id = ? AND buddy_id = ?').bind(user.id, buddy.id).run();
      return json({ level: user.level, own: false });
    }
    const lv = Number(body.level);
    if (!LEVELS[lv]) throw httpError(400, 'ระดับการคุยไม่ถูกต้อง');
    await db
      .prepare('INSERT INTO buddy_levels (user_id, buddy_id, level) VALUES (?, ?, ?) ON CONFLICT(user_id, buddy_id) DO UPDATE SET level = excluded.level')
      .bind(user.id, buddy.id, lv)
      .run();
    return json({ level: lv, own: true });
  }

  // ---------- ตัวตนของผู้เล่น ----------
  if (path === '/api/personas') {
    if (method === 'GET') return json({ personas: await listPersonas(db, user.id), max: PERSONA_MAX, limits: PERSONA_LIMITS });
    if (method === 'POST') {
      await createPersona(db, user.id, await readJson(request));
      return json({ personas: await listPersonas(db, user.id) }, 201);
    }
  }
  if (path === '/api/personas/active' && method === 'POST') {
    const body = await readJson(request);
    await activatePersona(db, user.id, body.id || null);
    return json({ personas: await listPersonas(db, user.id) });
  }
  const personaMatch = path.match(/^\/api\/personas\/([a-f0-9]{24})$/);
  if (personaMatch) {
    if (method === 'PUT') await updatePersona(db, user.id, personaMatch[1], await readJson(request));
    else if (method === 'DELETE') await deletePersona(db, user.id, personaMatch[1]);
    else throw httpError(405, 'ไม่รองรับ');
    return json({ personas: await listPersonas(db, user.id) });
  }

  // ---------- แผงแอดมิน ----------
  if (path === '/api/admin/announcements') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    if (method === 'GET') return json({ announcements: await listAll(db), limits: ANN_LIMITS });
    if (method === 'POST') return json({ announcement: await createAnnouncement(db, user, await readJson(request)) }, 201);
  }
  const annMatch = path.match(/^\/api\/admin\/announcements\/([a-f0-9]{24})$/);
  if (annMatch) {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    if (method === 'DELETE') { await deleteAnnouncement(db, annMatch[1]); return json({ ok: true }); }
    if (method === 'POST') {
      const body = await readJson(request);
      await setAnnouncementActive(db, annMatch[1], !!body.active);
      return json({ ok: true });
    }
  }

  if (path === '/api/admin/stats' && method === 'GET') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    const day = now() - 86400000;
    const one = (sql, ...b) => db.prepare(sql).bind(...b).first();
    const [users, newUsers, made, pub, msgs, active, top, recent] = await Promise.all([
      one('SELECT COUNT(*) AS n FROM users'),
      one('SELECT COUNT(*) AS n FROM users WHERE created_at > ?', day),
      one('SELECT COUNT(*) AS n FROM buddies'),
      one("SELECT COUNT(*) AS n FROM buddies WHERE visibility = 'public' AND status = 'active'"),
      one("SELECT COUNT(*) AS n FROM messages WHERE role = 'user' AND created_at > ?", day),
      one("SELECT COUNT(DISTINCT c.user_id) AS n FROM messages m JOIN chats c ON c.id = m.chat_id WHERE m.role = 'user' AND m.created_at > ?", day),
      db.prepare('SELECT buddy_id, chats FROM buddy_stats ORDER BY chats DESC LIMIT 10').all(),
      db.prepare('SELECT u.username, u.display_name, u.created_at, COALESCE(w.coins, 0) AS coins FROM users u LEFT JOIN wallets w ON w.user_id = u.id ORDER BY u.created_at DESC LIMIT 15').all(),
    ]);
    const topList = [];
    for (const r of top.results) {
      const b = await getBuddy(db, env, user, r.buddy_id);
      topList.push({ id: r.buddy_id, name: b?.name || r.buddy_id, emoji: b?.emoji || '', chats: r.chats, badge: badgeFor(r.chats) });
    }
    return json({
      users: users.n, newUsers: newUsers.n, buddies: made.n, publicBuddies: pub.n, messages24h: msgs.n, activeUsers24h: active.n,
      top: topList,
      recentUsers: recent.results.map((u) => ({ username: u.username, displayName: u.display_name, createdAt: u.created_at, coins: u.coins })),
    });
  }

  // แอดมินจัดการเหรียญ: ดูยอดทุกคน ให้ ยึด ตั้งยอด และดูบันทึก
  // log ว่าโมเดล AI ตัวไหนล้มเพราะอะไร (?hours=24)
  if (path === '/api/admin/ai-log' && method === 'GET') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    const providers = configuredProviders(env).map((p) => ({ id: p.id, name: p.name, model: activeModel(p) }));
    // เวลาไป-กลับฐานข้อมูลหนึ่งรอบ และที่ตั้ง: ถ้าสูง (เกิน 100 ms) แปลว่าฐานข้อมูลอยู่ไกลผู้เล่น ทุกหน้าจะช้าตาม
    const t0 = Date.now();
    const ping = await db.prepare('SELECT 1 AS x').all().catch(() => null);
    const dbInfo = { ms: Date.now() - t0, region: ping?.meta?.served_by_region || '', colo: request.cf?.colo || '' };
    return json({ ...(await aiFailureReport(db, url.searchParams.get('hours'))), providers, db: dbInfo });
  }
  if (path === '/api/admin/wallets' && method === 'GET') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    return json({ users: await listWallets(db, url.searchParams.get('q')), log: await coinLog(db) });
  }
  if (path === '/api/admin/coins' && method === 'POST') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    const out = await adjustCoins(db, user, await readJson(request));
    return json({ ...out, log: await coinLog(db) });
  }

  // แอดมินตรวจสลิปเติมเหรียญที่ระบบอัตโนมัติยืนยันไม่ได้
  if (path === '/api/admin/topups' && method === 'GET') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    return json({ orders: await adminTopups(db, url.searchParams.get('status')) });
  }
  // เครื่องมือทดสอบ: ตั้งสิทธิ์ Amazing / ลองส่งสลิปให้บริการตรวจสลิปโดยไม่เติมเหรียญ
  if (path === '/api/admin/perks' && method === 'POST') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    const body = await readJson(request);
    return json(await adminSetPerks(db, body.username, body.days, body.kind === 'model' ? 'model' : 'amazing'));
  }
  if (path === '/api/admin/slip-test' && method === 'POST') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    const body = await readJson(request);
    return json(await testSlip(db, env, body.dataUrl));
  }
  const topAdm = path.match(/^\/api\/admin\/topups\/([a-f0-9]{24})$/);
  if (topAdm && method === 'POST') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    const body = await readJson(request);
    return json({ order: await adminDecide(db, topAdm[1], body.action, body.note) });
  }

  // แอดมินตั้งค่ารางวัล (ครีเอเตอร์ เชิญเพื่อน โมเดลพิเศษ) และบัตรของขวัญ
  if (path === '/api/admin/rewards') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    const settings = method === 'PUT' ? await saveSettings(db, await readJson(request)) : await getSettings(db);
    if (method === 'GET' || method === 'PUT') return json({ settings, premiumModel: premiumConfigured(env), creatorPromo: await creatorPromoWindow(db, settings) });
  }
  if (path === '/api/admin/gift-codes') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    if (method === 'GET') return json({ codes: await listGiftCodes(db) });
    if (method === 'POST') {
      const code = await createGiftCode(db, user, await readJson(request));
      return json({ code, codes: await listGiftCodes(db) }, 201);
    }
  }
  const giftAdm = path.match(/^\/api\/admin\/gift-codes\/([A-Za-z0-9_-]{4,32})$/);
  if (giftAdm) {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    if (method === 'POST') await setGiftCodeActive(db, giftAdm[1], !!(await readJson(request)).active);
    else if (method === 'DELETE') await deleteGiftCode(db, giftAdm[1]);
    else throw httpError(405, 'ไม่รองรับ');
    return json({ codes: await listGiftCodes(db) });
  }

  // ---------- คำสั่งลัด ----------
  if (path === '/api/shortcuts' && method === 'GET') {
    return json({ shortcuts: await listShortcuts(db, user.id), max: SHORTCUT_MAX, examples: SHORTCUT_EXAMPLES });
  }
  if (path === '/api/shortcuts' && method === 'POST') {
    return json({ shortcut: await createShortcut(db, user.id, await readJson(request)) }, 201);
  }
  const scMatch = path.match(/^\/api\/shortcuts\/([a-f0-9]{24})$/);
  if (scMatch && method === 'PUT') {
    return json({ shortcut: await updateShortcut(db, user.id, scMatch[1], await readJson(request)) });
  }
  if (scMatch && method === 'DELETE') {
    await deleteShortcut(db, user.id, scMatch[1]);
    return json({ ok: true });
  }

  // ---------- รายงานปัญหา ----------
  if (path === '/api/bugs' && method === 'POST') {
    return json(await createBug(db, user, await readJson(request)), 201);
  }
  if (path === '/api/admin/bugs' && method === 'GET') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    return json({ bugs: await listBugs(db) });
  }
  const bugMatch = path.match(/^\/api\/admin\/bugs\/([a-f0-9]{24})$/);
  if (bugMatch && (method === 'POST' || method === 'DELETE')) {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    if (method === 'DELETE') await deleteBug(db, bugMatch[1]);
    else await setBugStatus(db, bugMatch[1], (await readJson(request)).status);
    return json({ bugs: await listBugs(db) });
  }

  if (path === '/api/admin/reports' && method === 'GET') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    return json({
      reports: await listReports(db), reviews: await listReportedReviews(db), pending: await listPendingBuddies(db), stages: await listStageRequests(db),
    });
  }
  // แอดมิน: รับทำ / ไม่รับทำคำขอ และอัปโหลดตัว 3D (VRM) ให้บัดดี้ตัวไหนก็ได้ (รวมบัดดี้ของระบบ)
  // อัปโหลดเป็นท่อน: POST .../model (เริ่ม) → PUT .../model/:upload/:ลำดับท่อน → POST .../model/:upload/done
  const adminStageMatch = path.match(/^\/api\/admin\/stage\/([a-z0-9_]{2,40})(?:\/(request|model)(?:\/([a-f0-9]{24})\/(\d{1,2}|done))?)?$/);
  if (adminStageMatch) {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    const [, id, part, uploadId, step] = adminStageMatch;
    const buddy = await getBuddy(db, env, user, id);
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    if (!part && method === 'GET') return json({ stage: await getAdminStage(db, id) });
    if (part === 'request' && method === 'POST') {
      const body = await readJson(request);
      return json(await setRequestStatus(db, id, body.action, body.note));
    }
    if (part === 'model' && !uploadId && method === 'POST') return json(await beginModelUpload(env, db, user, id, await readJson(request)));
    if (part === 'model' && uploadId && step !== 'done' && method === 'PUT') return json(await putModelPart(env, db, id, uploadId, Number(step), request));
    if (part === 'model' && uploadId && step === 'done' && method === 'POST') {
      return json({ stage: await finishModelUpload(env, db, id, uploadId, buddy.creatorId || '') });
    }
    if (part === 'model' && !uploadId && method === 'DELETE') return json({ stage: await removeModel(env, db, id) });
  }
  const statusMatch = path.match(/^\/api\/admin\/buddies\/(b_[a-f0-9]{24})\/status$/);
  if (statusMatch && method === 'POST') {
    if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
    const body = await readJson(request);
    await setBuddyStatus(db, statusMatch[1], body.status, body.note);
    // อนุมัติแล้ว: จ่ายรางวัลครีเอเตอร์ขั้นที่มีคนคุยครบไปแล้วระหว่างรอตรวจ
    const paid = body.status === 'active'
      ? await payCreatorRewards(db, await loadBuddyRow(db, statusMatch[1]), { force: true }).catch((e) => { console.error('creator reward', e); return null; })
      : null;
    return json({ ok: true, paid: paid || [] });
  }

  // ---------- System Prompt (ผู้พัฒนา / ผู้สร้างบัดดี้) ----------
  if (path === '/api/prompts' && method === 'GET') {
    const admin = isAdmin(env, user);
    const editable = BUDDIES.filter((b) => canEditBuddy(env, user, b));
    if (!admin && editable.length === 0) throw httpError(403, 'เฉพาะผู้พัฒนาหรือผู้สร้างบัดดี้เท่านั้น');
    const saved = Object.fromEntries((await listPrompts(db)).map((r) => [r.scope, r.text]));
    return json({
      maxLength: MAX_PROMPT_LEN,
      global: admin ? { text: saved.global || '' } : null,
      buddies: editable.map((b) => ({ id: b.id, name: b.name, emoji: b.emoji, text: saved[`buddy:${b.id}`] || '' })),
    });
  }
  if (path === '/api/prompts' && method === 'PUT') {
    const body = await readJson(request);
    let scope;
    if (body.scope === 'global') {
      if (!isAdmin(env, user)) throw httpError(403, 'เฉพาะผู้พัฒนาเท่านั้น');
      scope = 'global';
    } else {
      const buddy = findBuddy(body.buddyId);
      if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
      if (!canEditBuddy(env, user, buddy)) throw httpError(403, 'แก้ได้เฉพาะบัดดี้ที่คุณสร้าง');
      scope = `buddy:${buddy.id}`;
    }
    const text = await savePrompt(db, scope, body.text, user.id);
    return json({ ok: true, text });
  }
  // ดู System Prompt ฉบับเต็มที่ส่งให้ AI จริง (รวมกฎความปลอดภัย)
  if (path === '/api/prompts/preview' && method === 'GET') {
    const buddy = await getBuddy(db, env, user, url.searchParams.get('buddyId'));
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    if (!canEditBuddy(env, user, buddy)) throw httpError(403, 'เฉพาะผู้พัฒนาหรือผู้สร้างบัดดี้เท่านั้น');
    const custom = await customPrompts(db, buddy);
    const persona = await getActivePersona(db, user.id);
    custom.persona = personaSection(persona);
    custom.core = await loadCore(db, buddy, custom.buddy);
    return json({ prompt: buildSystemPrompt(buddy, persona?.name || user.display_name, await levelFor(db, user, buddy.id), custom) });
  }

  // ---------- แชท ----------
  if (path === '/api/chats' && method === 'GET') {
    const { results } = await db
      .prepare('SELECT id, buddy_id, preview, created_at, updated_at FROM chats WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100')
      .bind(user.id)
      .all();
    return json({ chats: results.map(chatView) });
  }

  if (path === '/api/chats' && method === 'POST') {
    const body = await readJson(request);
    const buddy = await getBuddy(db, env, user, body.buddyId);
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
    if (buddy.status === 'draft') throw httpError(400, 'บัดดี้ตัวนี้ยังเป็นแบบร่าง กรอกข้อมูลให้ครบแล้วกดบันทึกก่อนถึงจะคุยได้');
    const id = newId();
    const t = now();
    await db.batch([
      db.prepare('INSERT INTO chats (id, user_id, buddy_id, preview, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id, user.id, buddy.id, preview(fillVars(buddy.firstMessage, await playerName(db, user), buddy.name)), t, t),
      db.prepare('INSERT INTO messages (chat_id, role, content, created_at) VALUES (?, ?, ?, ?)')
        .bind(id, 'assistant', buddy.firstMessage, t),
    ]);
    return json({ chat: await chatWithMessages(db, id) }, 201);
  }

  if (chatMatch) {
    const [, chatId, rawAction, msgId] = chatMatch;
    const action = msgId ? '/message' : rawAction;
    const chat = chatRow?.user_id === user.id ? chatRow : null;
    if (!chat) throw httpError(404, 'ไม่พบแชทนี้');
    // รายงานข้อความของ AI: ทำได้แม้บัดดี้ถูกซ่อนไปแล้ว
    if (action === '/report' && method === 'POST') return json(await reportMessage(db, user, chat, await readJson(request)), 201);
    const buddy = await chatBuddy(db, env, user, chat.buddy_id, chatBuddyData);
    if (!buddy && method !== 'DELETE') throw httpError(404, 'บัดดี้ตัวนี้ถูกลบหรือถูกซ่อนไปแล้ว');
    // หน้าเว็บขอแบบสตรีม: ส่งคำตอบทีละส่วน · หน้าเว็บรุ่นเก่าที่ยังเปิดค้างอยู่ได้ JSON ก้อนเดียวเหมือนเดิม
    const reply = (body, job) => (body?.stream === true ? streamReply(ctx, job) : job({}).then((out) => json(out)));

    if (!action && method === 'GET') {
      const [counts, full, bondRow] = await Promise.all([
        getChatCounts(reads, [buddy.id]), chatWithMessages(reads, chatId), getBond(reads, user.id, buddy.id),
      ]);
      const chats = counts[buddy.id] || 0;
      return json({
        chat: full,
        buddy: { ...publicBuddy(buddy, user), chats, badge: badgeFor(chats) },
        bond: bondView(bondRow),
      });
    }

    // ข้อความเก่ากว่า ?before=<id> (เลื่อนขึ้นไปดูประวัติ)
    if (action === '/messages' && method === 'GET') {
      const before = Number(url.searchParams.get('before')) || 0;
      if (!before) throw httpError(400, 'ต้องระบุ before');
      return json(await messagePage(db, chatId, before, url.searchParams.get('limit')));
    }

    if (!action && method === 'DELETE') {
      await db.batch([
        db.prepare('DELETE FROM messages WHERE chat_id = ?').bind(chatId),
        db.prepare('DELETE FROM chats WHERE id = ?').bind(chatId),
        db.prepare('DELETE FROM chat_memory WHERE chat_id = ?').bind(chatId),
      ]);
      return json({ ok: true });
    }

    if (action === '/messages' && method === 'POST') {
      const body = await readJson(request);
      const text = String(body.text || '').trim().slice(0, MAX_MESSAGE_LEN);
      if (!text) throw httpError(400, 'พิมพ์ข้อความก่อนส่ง');
      // ตรวจโควตา และอ่านทุกอย่างที่ต้องใช้ตอบ พร้อมกันรอบเดียว
      const [, special, known] = await Promise.all([
        enforceDailyLimit(reads, env, user.id), specialPlan(reads, env, user, body.special === true), loadReplyContext(reads, user, buddy, chatId),
      ]);
      // บันทึกข้อความผู้เล่นไปพร้อมกับที่ AI เริ่มคิด (ต้องบันทึกเสร็จก่อนบันทึกคำตอบเสมอ)
      const saved = db.prepare('INSERT INTO messages (chat_id, role, content, created_at) VALUES (?, ?, ?, ?)')
        .bind(chatId, 'user', text, now()).run();
      saved.catch(() => {});
      return reply(body, async (live) => {
        // บัดดี้ให้ค่าความสัมพันธ์เองในคำตอบ [rel ±N] (ถ้าไม่มีค่อยให้ตัวประเมินแยกคิดแทน)
        const [out, count] = await Promise.all([
          replyAndSave(db, env, user, buddy, chat, { scoreText: text, newText: text, saved, known, special, bg, ...live }),
          countChat(db, user, buddy).catch((e) => { console.error(e); return { counted: false }; }),
        ]);
        // รางวัลครีเอเตอร์ / รางวัลคนเชิญ (พลาดได้ ไม่กระทบแชท) ทำต่อหลังส่งคำตอบ
        const rewards = (async () => {
          await recordChatter(db, buddy, user.id, await deviceUserIds(db, request)).catch((e) => console.error('creator reward', e));
          await checkInviteActivity(db, user.id).catch((e) => console.error('invite reward', e));
        })();
        if (bg) bg(rewards);
        else await rewards;
        return { ...out, count };
      });
    }

    // ความจำของบัดดี้: ดูสิ่งที่บัดดี้จำเกี่ยวกับเรา (ทุกแชท) และเรื่องราวในแชทนี้ สั่งลืมทีละข้อหรือทั้งหมดได้
    if (action === '/memory' && method === 'GET') {
      const persona = await getActivePersona(db, user.id);
      const [mem, facts] = await Promise.all([loadMemory(db, chatId), loadFacts(db, user.id, buddy.id, persona?.id)]);
      return json({ story: mem.summary || '', facts, player: persona?.name || user.display_name });
    }
    if (action === '/memory/forget' && method === 'POST') {
      const body = await readJson(request).catch(() => ({}));
      const persona = await getActivePersona(db, user.id);
      const line = typeof body?.line === 'string' ? body.line.slice(0, 2000) : '';
      const facts = await forgetFacts(db, user.id, buddy.id, persona?.id, line);
      return json({ facts });
    }

    // ส่องกระเป๋าตังค์บัดดี้: ดูประวัติฟรี ส่องใหม่เสียเหรียญ
    if (action === '/wallet' && method === 'GET') {
      return json({ history: await walletHistory(db, user.id, buddy.id), ...(await peekStatus(db, user)) });
    }
    if (action === '/wallet' && method === 'POST') {
      const out = await peekWallet(db, env, user, buddy, chatId);
      return json({ ...out, wallet: await getWallet(db, user.id) });
    }
    // ช่วยคิดคำตอบ 3 แบบ
    if (action === '/suggest' && method === 'GET') {
      return json(await suggestStatus(db, user));
    }
    if (action === '/suggest' && method === 'POST') {
      const out = await suggestReplies(db, env, user, buddy, chatId);
      return json({ ...out, wallet: await getWallet(db, user.id) });
    }

    // ให้ของขวัญบัดดี้: หักเหรียญ เพิ่มความสนิท แล้วบัดดี้ตอบรับในบท
    if (action === '/gift' && method === 'POST') {
      const body = await readJson(request);
      const gift = findGift(body.item);
      if (!gift) throw httpError(400, 'ไม่พบของขวัญชิ้นนี้');
      await enforceDailyLimit(db, env, user.id);
      await buyGift(db, user.id, buddy.id, gift);
      await db.prepare('INSERT INTO messages (chat_id, role, content, created_at) VALUES (?, ?, ?, ?)')
        .bind(chatId, 'user', `*ยื่น${gift.emoji} ${gift.name}ให้ ${buddy.name}*`, now()).run();
      const bond = await addBond(db, user.id, buddy.id, gift.bond);
      return reply(body, async (live) => {
        const out = await replyAndSave(db, env, user, buddy, chat, { bg, ...live });
        return { ...out, bond, gift, wallet: await getWallet(db, user.id) };
      });
    }

    // แก้ข้อความ: ข้อความของเรา (เลือกให้บัดดี้ตอบใหม่จากจุดนั้นได้) หรือคำตอบของบัดดี้
    if (action === '/message' && method === 'PUT') {
      const body = await readJson(request);
      const msg = await db.prepare('SELECT id, role, content FROM messages WHERE id = ? AND chat_id = ?').bind(Number(msgId), chatId).first();
      if (!msg) throw httpError(404, 'ไม่พบข้อความนี้');
      const isUser = msg.role === 'user';
      let text = String(body.text || '').replace(/\r/g, '').trim();
      if (!isUser) text = extractRel(text).text; // ห้ามแก้ค่าความสัมพันธ์ผ่านการแก้ข้อความ
      if (!text) throw httpError(400, 'ข้อความว่างเปล่า');
      if (text.length > (isUser ? MAX_MESSAGE_LEN : MAX_EDIT_LEN)) throw httpError(400, 'ข้อความยาวเกินไป');
      const resend = isUser && !!body.resend;
      if (resend) {
        // ตอบใหม่ได้เฉพาะช่วงที่ยังย้อนความจำกลับไปก่อนข้อความนี้ได้
        if (!(await canRewind(db, chatId, msg.id))) throw httpError(400, 'ข้อความนี้เก่าเกินไปที่จะให้ตอบใหม่ แก้ได้อย่างเดียว');
        await enforceDailyLimit(db, env, user.id);
      }
      const special = resend ? await specialPlan(db, env, user, body.special === true) : null;
      const keep = isUser ? '' : (String(msg.content).match(/^\s*\[rel\s*[+-]?\d+\][ \t]*\n?/i)?.[0] || '');
      const stmts = [db.prepare('UPDATE messages SET content = ? WHERE id = ?').bind(keep + text, msg.id)];
      if (resend) stmts.push(db.prepare('DELETE FROM messages WHERE chat_id = ? AND id > ?').bind(chatId, msg.id));
      // ข้อความนี้ถูกจดเป็นความจำไปแล้ว: ย้อนความจำกลับก่อน แล้วจดใหม่จากข้อความที่แก้ (ย้อนไม่ได้ก็ใช้ความจำเดิม)
      await rewindMemory(db, chat, msg.id);
      await db.batch(stmts);
      // ตอบใหม่หลังแก้ไม่ได้แต้มความสัมพันธ์เพิ่ม (กันปั๊มแต้ม)
      if (resend) return reply(body, (live) => replyAndSave(db, env, user, buddy, chat, { special, bg, ...live }));
      const last = await db.prepare('SELECT id FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT 1').bind(chatId).first();
      if (!isUser && last?.id === msg.id) await db.prepare('UPDATE chats SET preview = ? WHERE id = ?').bind(preview(text), chatId).run();
      return json({ chat: await chatWithMessages(db, chatId) });
    }

    // ลบข้อความทีละข้อความ (ของเราหรือของบัดดี้) — ค่าความสัมพันธ์ที่ได้ไปแล้วไม่เปลี่ยน
    if (action === '/message' && method === 'DELETE') {
      const msg = await db.prepare('SELECT id FROM messages WHERE id = ? AND chat_id = ?').bind(Number(msgId), chatId).first();
      if (!msg) throw httpError(404, 'ไม่พบข้อความนี้');
      const left = await db.prepare('SELECT COUNT(*) AS n FROM messages WHERE chat_id = ?').bind(chatId).first();
      if ((left?.n || 0) <= 1) throw httpError(400, 'ลบข้อความสุดท้ายของแชทไม่ได้ ถ้าไม่อยากเก็บไว้ ลบทั้งแชทแทนได้');
      await rewindMemory(db, chat, msg.id);
      await db.prepare('DELETE FROM messages WHERE id = ?').bind(msg.id).run();
      const last = await db.prepare('SELECT content FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT 1').bind(chatId).first();
      if (last) await db.prepare('UPDATE chats SET preview = ? WHERE id = ?').bind(preview(extractRel(last.content).text), chatId).run();
      return json({ chat: await chatWithMessages(db, chatId) });
    }

    // ลบหลายข้อความพร้อมกัน (แตะเลือกในแชท) — ค่าความสัมพันธ์ที่ได้ไปแล้วไม่เปลี่ยน
    // ความจำของบัดดี้ย้อนกลับไปก่อนข้อความแรกที่ลบ แล้วค่อยจดใหม่จากข้อความที่เหลือ (เหมือนลบทีละข้อความ)
    if (action === '/messages/delete' && method === 'POST') {
      const body = await readJson(request);
      const ids = [...new Set((Array.isArray(body?.ids) ? body.ids : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
      if (!ids.length) throw httpError(400, 'เลือกข้อความที่จะลบก่อน');
      if (ids.length > MAX_BULK_DELETE) throw httpError(400, `ลบได้ครั้งละไม่เกิน ${MAX_BULK_DELETE} ข้อความ`);
      const list = JSON.stringify(ids);
      const [found, left] = await Promise.all([
        db.prepare('SELECT id FROM messages WHERE chat_id = ? AND id IN (SELECT value FROM json_each(?))').bind(chatId, list).all(),
        db.prepare('SELECT COUNT(*) AS n FROM messages WHERE chat_id = ?').bind(chatId).first(),
      ]);
      const hit = found.results.map((r) => r.id);
      if (!hit.length) throw httpError(404, 'ไม่พบข้อความที่เลือก อาจถูกลบไปแล้ว');
      if ((left?.n || 0) - hit.length < 1) throw httpError(400, 'ลบทุกข้อความในแชทไม่ได้ ต้องเหลืออย่างน้อย 1 ข้อความ ถ้าไม่อยากเก็บไว้ ลบทั้งแชทแทนได้');
      await rewindMemory(db, chat, Math.min(...hit));
      await db.prepare('DELETE FROM messages WHERE chat_id = ? AND id IN (SELECT value FROM json_each(?))').bind(chatId, JSON.stringify(hit)).run();
      const last = await db.prepare('SELECT content FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT 1').bind(chatId).first();
      if (last) await db.prepare('UPDATE chats SET preview = ? WHERE id = ?').bind(preview(extractRel(last.content).text), chatId).run();
      return json({ chat: await chatWithMessages(db, chatId), deleted: hit.length });
    }

    // ปุ่ม "เล่าต่อ": บัดดี้ดำเนินเรื่องต่อเองโดยผู้เล่นไม่ต้องพิมพ์ (ไม่บันทึกข้อความฝั่งผู้เล่น ไม่ได้แต้มความสัมพันธ์)
    if (action === '/continue' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const [, special, known] = await Promise.all([
        enforceDailyLimit(reads, env, user.id), specialPlan(reads, env, user, body?.special === true), loadReplyContext(reads, user, buddy, chatId),
      ]);
      if (known.rows[0]?.role !== 'assistant') throw httpError(400, 'บัดดี้ยังไม่ได้ตอบข้อความล่าสุด ลองกดตอบใหม่ก่อนนะ');
      return reply(body, (live) => replyAndSave(db, env, user, buddy, chat, { continueStory: true, known, special, bg, ...live }));
    }

    if (action === '/regenerate' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const style = REGEN_STYLES.includes(body?.style) ? body.style : 'again';
      const [, special, known] = await Promise.all([
        enforceDailyLimit(reads, env, user.id), specialPlan(reads, env, user, body?.special === true), loadReplyContext(reads, user, buddy, chatId),
      ]);
      const [newest, before] = known.rows;
      // คงค่าความสัมพันธ์ของคำตอบเดิมไว้ (สุ่มใหม่ไม่ได้แต้มเพิ่ม)
      let keepRel = 0;
      let previous = '';
      // ตอบใหม่ได้เฉพาะคำตอบล่าสุดของบัดดี้ (ไม่ใช่คำทักแรก) หรือเมื่อข้อความล่าสุดเป็นของผู้ใช้ที่ยังไม่มีคำตอบ
      if (newest?.role === 'assistant' && before) {
        const x = extractRel(newest.content);
        keepRel = x.rel || 0;
        previous = tidyCommas(x.text);
      } else if (newest?.role !== 'user') {
        throw httpError(400, 'ยังไม่มีคำตอบให้สุ่มใหม่');
      }
      // ลบคำตอบเดิมหลังได้คำตอบใหม่แล้วเท่านั้น ถ้า AI ล่ม คำตอบเดิมยังอยู่
      // คำตอบเดิมเป็นการ "เล่าต่อ" (ก่อนหน้าเป็นคำตอบของบัดดี้เหมือนกัน): สุ่มใหม่แบบเล่าต่อ
      const continueStory = !!previous && before.role === 'assistant';
      return reply(body, (live) => replyAndSave(db, env, user, buddy, chat, {
        keepRel, hint: regenNote(style, buddy, previous), replaceId: previous ? newest.id : 0, known, special, continueStory, bg, ...live,
      }));
    }
  }

  throw httpError(404, 'ไม่พบ API นี้');
}

/* ---------- สร้างคำตอบของบัดดี้ ---------- */

// ระดับการคุยของบัดดี้ตัวนี้ (ถ้าไม่ได้ตั้งแยก ใช้ระดับหลักของบัญชี)
async function levelFor(db, user, buddyId) {
  const r = await db.prepare('SELECT level FROM buddy_levels WHERE user_id = ? AND buddy_id = ?').bind(user.id, buddyId).first();
  return r?.level || user.level;
}

// ทุกอย่างที่ต้องอ่านก่อนตอบ เรียกพร้อมกันด้วย batchReads จึงวิ่งไปฐานข้อมูลรอบเดียว (เดิม 9 รอบต่อกัน)
async function loadReplyContext(db, user, buddy, chatId) {
  const [msgs, persona, custom, bondRow, mem, perkModel, level, facts, coreRow] = await Promise.all([
    db.prepare('SELECT id, role, content FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT ?').bind(chatId, MAX_HISTORY + 1).all(),
    getActivePersona(db, user.id), customPrompts(db, buddy), getBond(db, user.id, buddy.id),
    loadMemory(db, chatId), hasPremiumModel(db, user.id), levelFor(db, user, buddy.id),
    loadActiveFacts(db, user.id, buddy.id), loadCoreRow(db, buddy),
    loadAiState(db),
  ]);
  return { rows: msgs.results, persona, custom, bondRow, mem, perkModel, level, facts, core: coreFromRow(coreRow, buddy, custom.buddy) };
}

// ส่งคำตอบแบบ Server-Sent Events: delta = ข้อความที่เพิ่งพิมพ์, reset = เริ่มพิมพ์ใหม่ (สลับโมเดล), done = คำตอบฉบับจริง, error
// งานทำต่อจนบันทึกเสร็จแม้เน็ตผู้เล่นหลุดกลางทาง (waitUntil) กลับมาแล้วเห็นคำตอบเลย ไม่ต้องขอใหม่
function streamReply(ctx, job) {
  const { readable, writable } = new TransformStream();
  const out = writable.getWriter();
  const enc = new TextEncoder();
  let open = true;
  const write = (text) => { if (open) out.write(enc.encode(text)).catch(() => { open = false; }); };
  const send = (event, data) => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  let held = '';
  let sentAt = 0;
  let tidy = commaStream();
  const live = {
    // รวมส่วนเล็กๆ ส่งเป็นช่วง ราว 20 ครั้งต่อวินาทีก็ลื่นพอ
    onText: (t) => {
      held += t;
      if (Date.now() - sentAt < 50) return;
      const text = tidy(held);
      if (text) send('delta', { text });
      held = '';
      sentAt = Date.now();
    },
    onReset: () => { held = ''; tidy = commaStream(); send('reset', {}); },
  };
  const beat = setInterval(() => write(': ping\n\n'), 5000);
  write(': start\n\n');
  const run = (async () => {
    try {
      send('done', await job(live));
    } catch (e) {
      if (!e.status) console.error(e);
      send('error', { ...errorBody(e), status: e.status || 500 });
    } finally {
      clearInterval(beat);
      if (open) await out.close().catch(() => {});
    }
  })();
  ctx?.waitUntil?.(run);
  return new Response(readable, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Content-Type-Options': 'nosniff' },
  });
}

async function replyAndSave(db, env, user, buddy, chat, opts = {}) {
  const chatId = chat.id;
  const known = opts.known || await loadReplyContext(batchReads(db), user, buddy, chatId);
  const { persona, custom, bondRow, mem, level, facts } = known;
  const results = known.rows.filter((r) => r.id !== opts.replaceId);
  if (opts.newText) results.unshift({ id: 0, role: 'user', content: opts.newText });
  results.length = Math.min(results.length, MAX_HISTORY);
  // เก็บข้อความล่าสุดไว้ก่อน ตัดของเก่าทิ้งเมื่อเกินงบ token
  let budget = HISTORY_TOKENS;
  let keep = 0;
  while (keep < results.length && (keep === 0 || budget - estimateTokens(results[keep].content) >= 0)) budget -= estimateTokens(results[keep++].content);
  const history = results.slice(0, keep).reverse().map(({ role, content }) => ({ role, content }));
  const oldestSentId = results[keep - 1]?.id || (results[keep] ? results[keep].id + 1 : 0);
  const perkModel = opts.special ? opts.special.free : known.perkModel;
  // โมเดลพิเศษ: คนที่มีสิทธิ์จากการเติมเงินใช้ตลอด คนอื่นเลือกเปิดเองแล้วเสียเหรียญต่อคำตอบ
  const premium = perkModel || !!opts.special?.cost;
  const userName = persona?.name || user.display_name;
  custom.persona = personaSection(persona);
  custom.bond = bondPromptSection(bondRow, userName);
  custom.memory = memorySection({ story: mem.summary, facts }, buddy.name, userName);
  custom.memoryHint = memoryReminder(Boolean(custom.memory), userName);
  custom.hasStory = Boolean(String(mem.summary || '').trim());
  custom.hint = opts.hint || '';
  custom.premium = premium;
  // แก่นนิสัยที่ย่อไว้ (ยังไม่มีหรือผู้สร้างเพิ่งแก้: ใช้ต้นข้อความนิสัยไปก่อน แล้วย่อใหม่หลังตอบ)
  custom.core = known.core;
  // เล่าต่อ: ข้อความผู้เล่นแบบซ่อน ส่งให้ AI อย่างเดียว ไม่บันทึกลงแชท
  if (opts.continueStory) history.push({ role: 'user', content: continueNote(buddy, userName) });
  let reply;
  try {
    reply = await generateReply(env, buddy, userName, level, history, results.length === MAX_HISTORY || keep < results.length, custom, opts);
  } finally {
    await opts.saved; // ข้อความผู้เล่นต้องอยู่ในฐานข้อมูลก่อนคำตอบ และก่อนที่หน้าเว็บจะกดลองใหม่
  }
  // หักเหรียญเฉพาะเมื่อคำตอบมาจากโมเดลพิเศษจริง (ถ้าโมเดลพิเศษล่มแล้วสลับไปโมเดลปกติ ไม่เสียเหรียญ)
  let specialOut = null;
  if (opts.special?.cost && !perkModel) {
    if (reply.premium) {
      await addCoins(db, user.id, -opts.special.cost, `โมเดลพิเศษ: คำตอบจาก ${buddy.name}`.slice(0, 120));
      specialOut = { used: true, charged: opts.special.cost };
    } else {
      specialOut = { used: false, charged: 0 };
    }
  } else if (perkModel && opts.special) {
    specialOut = { used: !!reply.premium, charged: 0, free: true };
  }
  // ค่าความสัมพันธ์: เก็บเป็นแท็กบรรทัดแรกของข้อความ หน้าเว็บแสดงเป็นป้ายเหนือคำตอบ
  let bond;
  let bondStmt = null;
  let shown = opts.keepRel || 0;
  if (opts.scoreText != null) {
    const delta = reply.rel ?? await scoreMessage(env, buddy.name, opts.scoreText);
    ({ bond, stmt: bondStmt } = bondChange(db, user.id, buddy.id, bondRow, delta, REL_MAX));
    shown = bond.delta;
  }
  const t = now();
  // บันทึกทุกอย่างและอ่านแชทฉบับล่าสุดกลับมาในรอบเดียว
  const saved = await db.batch([
    ...(bondStmt ? [bondStmt] : []),
    db.prepare('INSERT INTO messages (chat_id, role, content, created_at) VALUES (?, ?, ?, ?)')
      .bind(chatId, 'assistant', relTag(shown) + reply.text, t),
    db.prepare('UPDATE chats SET preview = ?, updated_at = ? WHERE id = ?').bind(preview(reply.text), t, chatId),
    ...(opts.replaceId ? [db.prepare('DELETE FROM messages WHERE id = ? AND chat_id = ?').bind(opts.replaceId, chatId)] : []),
    chatStmt(db, chatId),
    pageStmt(db, chatId),
  ]);
  const [chatOut, pageOut] = saved.slice(-2);
  // จดความจำ (พลาดได้ ไม่กระทบคำตอบ) บน Cloudflare ทำต่อหลังส่งคำตอบแล้ว ผู้เล่นไม่ต้องรอ
  const memoryJob = updateMemory(db, env, { chat, buddy, userName, personaId: persona?.id, oldestSentId })
    .catch((e) => console.error('memory', e));
  const coreJob = custom.core ? null : refreshCore(db, env, buddy, custom.buddy).catch((e) => console.error('character core', e));
  if (opts.bg) {
    opts.bg(memoryJob);
    if (coreJob) opts.bg(coreJob);
  } else {
    await Promise.all([memoryJob, coreJob]);
  }
  const out = { reply: reply.text, rel: shown, provider: reply.provider, model: reply.model, chat: { ...chatView(chatOut.results[0]), ...pageView(pageOut.results) } };
  if (bond) out.bond = bond;
  if (specialOut) {
    out.special = specialOut;
    if (specialOut.charged) out.wallet = await getWallet(db, user.id);
  }
  return out;
}

export async function generateReply(env, buddy, userName, level, history, truncated = false, custom = {}, live = {}) {
  const fill = (t) => fillVars(t, userName, buddy.name);
  // คำตอบเก่าที่มีลูกน้ำคั่นประโยคไทย: เก็บให้เรียบร้อยก่อนส่ง โมเดลจะได้ไม่เขียนตามแบบเดิม
  const messages = history.map((m) => ({ role: m.role, content: m.role === 'assistant' ? tidyCommas(fill(m.content)) : m.content }));
  let rel = null;
  const pull = (raw) => {
    const x = extractRel(normalize(raw, buddy.name));
    if (rel === null) rel = x.rel;
    return x.text;
  };

  // แชทยาวจนตัดข้อความเก่าออก: ใส่คำทักแรกไว้ให้ AI ยังจำจุดเริ่มเรื่องได้
  // ยกเว้นมีความจำเรื่องราวแล้ว (คำทักแรกมักมีคำถามแรกพบ ใส่ซ้ำแล้ว AI ชอบวนกลับไปถามเรื่องเดิม)
  if (!custom.hasStory && (truncated || messages[0]?.role !== 'assistant')) messages.unshift({ role: 'assistant', content: fill(buddy.firstMessage) });

  if (configuredProviders(env).length === 0) {
    return { text: demoReply(buddy, userName, level), provider: 'demo', model: 'demo' };
  }

  // บรรทัดสถานะล่าสุดของเรื่อง: เตือน AI ทุกข้อความ และใช้เติมถ้า AI ลืม
  const statusOn = Boolean(buddy.speech?.status);
  const lastStatus = statusOn
    ? [...messages].reverse().map((m) => (m.role === 'assistant' ? statusLineOf(m.content) : '')).find(Boolean) || ''
    : '';
  const statusFallback = statusOn ? lastStatus || statusTemplate(fill(buddy.speech.status)) : '';

  const last = messages[messages.length - 1];
  // ต้นคำตอบที่แล้ว: บอก AI ว่าอย่าเปิดฉากซ้ำ (โมเดลเล็กชอบขึ้นต้นท่าเดิมทุกข้อความ)
  const lastBot = messages.slice(0, -1).reverse().find((m) => m.role === 'assistant');
  const opening = (/\*([^*\n]{8,})/.exec(lastBot?.content || '')?.[1] || '').slice(0, 45).trim();
  // ผู้สร้างหรือผู้เล่นตั้งใจให้มีคำถามแนวปรัชญา/ปริศนา: ไม่ห้ามและไม่ขอคำตอบใหม่
  const riddles = riddlesByDesign(buddy, custom.buddy) || playerWantsRiddles(history);
  const asking = { riddles, curious: asksByDesign(buddy, custom.buddy), asked: endsWithQuestion(lastBot?.content), riddled: isRiddleTalk(lastBot?.content) };
  if (last.role === 'user') last.content += formatReminder(buddy, userName, lastStatus, custom.core, opening, asking) + (custom.memoryHint || '') + (custom.hint || '');

  const system = buildSystemPrompt(buddy, userName, level, custom);
  // ฉบับย่อ ใช้เฉพาะเมื่อข้อมูลตัวละครยาวเกินที่เจ้า AI รับได้
  const slim = buildSystemPrompt(buddy, userName, level, custom, { slim: true });
  const ai = {
    temperature: chatTemperature(env), purpose: 'chat', maxTokens: REPLY_MAX_TOKENS, partial: true,
    onText: live.onText, onReset: live.onReset, bg: live.bg,
    ...(slim.length < system.length - 500 ? { slimSystem: slim } : {}),
    ...(custom.premium ? { premium: true } : {}),
  };
  let result = await chatWithFallback(env, system, messages, ai);
  let text = pull(result.text);

  // หลุดบท ข้ามเวลาเอง สั้นเกินไป หรือตั้งปริศนาเอง: ขอคำตอบใหม่ 1 ครั้ง
  const userText = history[history.length - 1]?.role === 'user' ? history[history.length - 1].content : '';
  const foreignOk = allowsForeign(buddy);
  const problem = (t) =>
    isSafetyMessage(t) ? null
      : !foreignOk && foreignCount(t) > FOREIGN_SLIP ? 'lang'
      : isOutOfCharacter(t) ? 'ooc'
      : isUnwantedTimeSkip(t, userText) ? 'skip'
      : isTooShort(t) ? 'short'
      : !riddles && isRiddleTalk(t) ? 'riddle'
      : null;
  const reason = problem(text);
  if (reason) {
    live.onReset?.();
    try {
      const retryMessages = messages.slice(0, -1).concat({ ...last, content: last.content + retryNote(buddy, userName, reason) });
      // ขอใหม่เพื่อคุณภาพเท่านั้น: งบเรียกน้อย ถ้าโควตาตึงอยู่จะใช้คำตอบแรกไปเลย
      const again = await chatWithFallback(env, system, retryMessages, { ...ai, purpose: 'retry', budget: 3, deadlineMs: 15000 });
      const candidate = pull(again.text);
      const left = problem(candidate);
      // ปริศนาเป็นปัญหาเบาที่สุด: ดีกว่าหลุดบทหรือสั้นเกินไป แต่ห้ามแลกคำตอบที่ใช้ได้กับคำตอบที่แย่กว่า
      const better = !left || (reason !== 'riddle' && (left === 'riddle' || (reason !== 'short' && left === 'short')));
      if (better) { result = again; text = candidate; }
      if (problem(text) === 'skip') text = stripTimeSkip(text);
      if (problem(text) === 'lang') text = stripForeign(text);
    } catch {
      // ใช้คำตอบแรกต่อไป
    }
  }
  // ยังมีภาษาอื่นหลุดมา (ขอใหม่ไม่ทัน หรือขอใหม่แล้วก็ยังติด): ตัดคำนั้นทิ้ง
  if (!foreignOk && !isSafetyMessage(text) && hasForeignScript(text)) text = stripForeign(text);

  // คำตอบหลุดรูปแบบ: ให้ AI จัดรูปแบบใหม่ 1 ครั้ง ถ้ายังไม่ผ่านค่อยซ่อมเอง
  const shape = check(text);
  if (!shape.ok && !isSafetyMessage(text)) {
    if (!shape.minor) try {
      const fixed = await chatWithFallback(env, repairPrompt(buddy, userName), [{ role: 'user', content: text }], { temperature: 0.2, maxTokens: REPLY_MAX_TOKENS, aux: true, purpose: 'repair', budget: 2, deadlineMs: 8000, bg: live.bg });
      const candidate = extractRel(normalize(fixed.text, buddy.name)).text;
      if (check(candidate).ok) text = candidate;
    } catch {
      // ใช้ตัวซ่อมด้านล่างแทน
    }
    if (!check(text).ok) text = forceFormat(text, buddy.name);
  }
  if (!isSafetyMessage(text)) {
    text = thirdPersonActions(text, buddy.name, userName, buddy.speech);
    if (statusOn) text = ensureStatusLine(text, statusFallback);
  }
  text = tidyCommas(text);
  return { text, rel, provider: result.provider, model: result.model, premium: !!result.premium };
}

// โมเดลพิเศษที่ผู้ใช้กดเปิดในแชท: คืน { free, cost } หรือ null ถ้าไม่ได้เปิด
// ตรวจเหรียญก่อนบันทึกข้อความ ถ้าไม่พอจะไม่เสียอะไรเลย
async function specialPlan(db, env, user, wanted) {
  if (!wanted || !premiumConfigured(env)) return null;
  const [free, settings] = await Promise.all([hasPremiumModel(db, user.id), getSettings(db)]);
  if (free) return { free: true, cost: 0 };
  if (!settings.specialCost) throw Object.assign(httpError(403, 'โมเดลพิเศษตอนนี้ใช้ได้เฉพาะคนที่เติมเหรียญ'), { code: 'special_paid_only' });
  const wallet = await getWallet(db, user.id);
  if (wallet.coins < settings.specialCost) {
    throw Object.assign(httpError(402, `เหรียญไม่พอใช้โมเดลพิเศษ (ใช้ ${settings.specialCost} เหรียญต่อคำตอบ) ปิดโมเดลพิเศษแล้วคุยต่อได้ฟรีนะ`), { code: 'special_coins' });
  }
  return { free: false, cost: settings.specialCost };
}

function specialInfo(env, settings, perks) {
  const available = premiumConfigured(env);
  return { available, cost: settings.specialCost, free: !!perks?.model, paidModelDays: settings.paidModelDays };
}


// คำสั่งเพิ่มเติม: Prompt หลัก + Prompt ของบัดดี้ (จากฟอร์ม Buddy Lab และ/หรือจากหน้าตั้งค่าของผู้พัฒนา)
async function customPrompts(db, buddy) {
  const saved = await loadPrompts(db, buddy.id);
  return { global: saved.global, buddy: [buddy.systemPrompt, saved.buddy].filter(Boolean).join('\n\n') };
}

async function enforceDailyLimit(db, env, userId) {
  const limit = Number(env.DAILY_MESSAGE_LIMIT) || DEFAULT_DAILY_LIMIT;
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM messages m JOIN chats c ON c.id = m.chat_id
       WHERE c.user_id = ? AND m.role = 'user' AND m.created_at > ?`,
    )
    .bind(userId, now() - 86400000)
    .first();
  if (row.n >= limit) throw httpError(429, `วันนี้ส่งข้อความครบ ${limit} ข้อความแล้ว พักก่อนแล้วกลับมาคุยใหม่นะ`);
}

/* ---------- ตัวช่วย ---------- */

async function userView(db, id) {
  const u = await db.prepare("SELECT id, username, display_name, level, pass_hash != '' AS has_password, google_sub IS NOT NULL AS has_google FROM users WHERE id = ?").bind(id).first();
  return toUserView(u);
}

function toUserView(u) {
  return { id: u.id, username: u.username, displayName: u.display_name, level: u.level, hasPassword: !!u.has_password, hasGoogle: !!u.has_google };
}

function chatView(c) {
  return { id: c.id, buddyId: c.buddy_id, preview: c.preview, createdAt: c.created_at, updatedAt: c.updated_at };
}

// ส่งเฉพาะข้อความล่าสุดทีละหน้า แชทยาวๆ จะได้เปิดเร็ว ข้อความเก่ากว่านั้นหน้าเว็บค่อยขอเพิ่มตอนเลื่อนขึ้น
const PAGE_MESSAGES = 40;
const messageView = (m) => ({ id: m.id, role: m.role, content: m.content, createdAt: m.created_at });

const chatStmt = (db, chatId) => db.prepare('SELECT id, buddy_id, preview, created_at, updated_at FROM chats WHERE id = ?').bind(chatId);
const pageStmt = (db, chatId, before = 0, n = PAGE_MESSAGES) => db
  .prepare(`SELECT id, role, content, created_at FROM messages WHERE chat_id = ?${before ? ' AND id < ?' : ''} ORDER BY id DESC LIMIT ?`)
  .bind(...(before ? [chatId, before, n + 1] : [chatId, n + 1]));
// คำตอบเก่าของบัดดี้ที่เก็บไว้ก่อนมีตัวเก็บลูกน้ำ: เก็บตอนแสดง ไม่แก้ในฐานข้อมูล
// ข้อความแรกสุดของแชทคือคำทักที่ผู้สร้างเขียนเอง แสดงตามที่เขียน
const pageView = (results, n = PAGE_MESSAGES) => {
  const hasMore = results.length > n;
  const messages = results.slice(0, n).reverse()
    .map((m, i) => messageView(m.role === 'assistant' && (hasMore || i > 0) ? { ...m, content: tidyCommas(m.content) } : m));
  return { messages, hasMore };
};

async function messagePage(db, chatId, before = 0, limit = PAGE_MESSAGES) {
  const n = Math.min(Math.max(Number(limit) || PAGE_MESSAGES, 1), 100);
  return pageView((await pageStmt(db, chatId, before, n).all()).results, n);
}

async function chatWithMessages(db, chatId) {
  const [chat, page] = await Promise.all([chatStmt(db, chatId).first(), messagePage(db, chatId)]);
  return { ...chatView(chat), ...page };
}

function preview(text) {
  return String(text).replace(/^\s*\[[^\]\n]*\][ \t]*$/gm, '').replace(/[*"]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

async function readJson(request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') throw httpError(400, 'ข้อมูลที่ส่งมาไม่ถูกต้อง');
  return body;
}

// โหมดเดโม: ยังไม่ได้ตั้ง API key — ตอบตัวอย่างเพื่อให้ทดสอบหน้าตาแอปได้
function demoReply(buddy, userName, level) {
  const lines = {
    1: `"${userName}... ดีใจนะที่มาคุยด้วย"`,
    2: `"หึ... คิดว่าพูดแบบนั้นแล้วจะใจอ่อนเหรอ ${userName}"`,
    3: `"มีเรื่องหนึ่งที่ยังไม่เคยบอก ${userName}... แต่คืนนี้อาจถึงเวลาแล้ว"`,
    4: `"เงียบก่อน ${userName}... ได้ยินเสียงนั่นไหม มีคนตามเรามา"`,
  };
  return (
    `*${buddy.name} เอียงคอมองคุณครู่หนึ่ง แล้วยิ้มมุมปาก*\n` +
    `${lines[level] || lines[1]}\n` +
    `*(โหมดเดโม: แอดมินยังไม่ได้ตั้ง API key บัดดี้จึงตอบได้แค่ข้อความตัวอย่าง)*`
  );
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}
