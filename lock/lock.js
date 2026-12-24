// 🔐 登入與解密共用程式（登入頁、管理頁共用；tools/ 的測試也用同一份）
// 每位同事一組 ECDH 金鑰：公鑰交給打包程式，私鑰用密碼加密。
// 每次打包都換新的資料鑰匙，只包給名單上的人，所以被刪掉的人打不開之後的資料。
(function (root) {
  const S = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
  const ITER = 600000, ABC = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";   // 去掉易混淆的 0 O 1 I L
  const CURVE = { name: "ECDH", namedCurve: "P-256" };
  const b64 = u => { let s = ""; for (const c of new Uint8Array(u)) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const rand = n => crypto.getRandomValues(new Uint8Array(n));
  function randText(n) {
    let s = "";
    while (s.length < n) for (const c of rand(32)) if (c < 248 && s.length < n) s += ABC[c % 31];
    return s;
  }
  const clean = p => String(p).toUpperCase().replace(/[^0-9A-Z]/g, "");
  const pretty = p => p.slice(0, 3) + "-" + p.slice(3).match(/.{1,4}/g).join("-");
  async function seal(key, bytes) { const iv = rand(12); return { iv: b64(iv), ct: b64(await S.encrypt({ name: "AES-GCM", iv }, key, bytes)) }; }
  async function unseal(key, o) { return new Uint8Array(await S.decrypt({ name: "AES-GCM", iv: unb64(o.iv) }, key, unb64(o.ct))); }
  async function pwKey(pw, salt, iter) {
    const base = await S.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]);
    return S.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function shareKey(priv, pub, id) {
    const bits = await S.deriveBits({ name: "ECDH", public: pub }, priv, 256);
    const hk = await S.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
    return S.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc.encode("p1-lock:" + id) }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  const importPriv = raw => S.importKey("pkcs8", raw, CURVE, false, ["deriveBits"]);
  const importPub = s => S.importKey("raw", unb64(s), CURVE, false, []);

  // 管理頁：產生一組密碼與對應的「鑰匙」代碼
  async function createUser(name, role) {
    const id = randText(3), pw = id + randText(12), salt = rand(16);
    const pair = await S.generateKey(CURVE, true, ["deriveBits"]);
    const priv = await seal(await pwKey(pw, salt, ITER), await S.exportKey("pkcs8", pair.privateKey));
    const user = { v: 1, id, name, role, iter: ITER, salt: b64(salt), pub: b64(await S.exportKey("raw", pair.publicKey)), priv };
    const body = b64(enc.encode(JSON.stringify(user)));
    return { password: pretty(pw), code: "KEY1." + body + "." + checksum(body) };
  }
  // 代碼尾端的檢查碼：貼漏或抄錯會被發現（舊代碼沒有檢查碼，仍可讀）
  const checksum = t => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h.toString(36); };
  const readCode = c => {
    const [, body, sum] = c.trim().split(".");
    if (sum && sum !== checksum(body)) throw new Error("代碼不完整或有錯字，請重新複製");
    return JSON.parse(dec.decode(unb64(body)));
  };

  // 打包程式：把資料鑰匙包給某一個人
  async function wrapFor(user, info) {
    const eph = await S.generateKey(CURVE, true, ["deriveBits"]);
    const key = await shareKey(eph.privateKey, await importPub(user.pub), user.id);
    return { id: user.id, iter: user.iter, salt: user.salt, priv: user.priv, eph: b64(await S.exportKey("raw", eph.publicKey)), box: await seal(key, enc.encode(JSON.stringify(info))) };
  }
  // 登入：密碼 → 私鑰（不可匯出）
  async function unlock(password, slots) {
    const pw = clean(password), slot = pw.length === 15 && slots.find(s => s.id === pw.slice(0, 3));
    if (!slot) return null;
    try {
      const raw = await unseal(await pwKey(pw, unb64(slot.salt), slot.iter), slot.priv);
      return { id: slot.id, raw, priv: await importPriv(raw) };
    } catch (e) { return null; }
  }
  async function openSlot(me, slots) {
    const slot = slots.find(s => s.id === me.id);
    if (!slot) return null;
    try { return JSON.parse(dec.decode(await unseal(await shareKey(me.priv, await importPub(slot.eph), slot.id), slot.box))); }
    catch (e) { return null; }
  }
  const aesKey = s => S.importKey("raw", unb64(s), "AES-GCM", false, ["encrypt", "decrypt"]);
  async function openFile(k, buf) { const u = new Uint8Array(buf); return new Uint8Array(await S.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, await aesKey(k), u.slice(12))); }
  async function sealFile(k, bytes) {
    const iv = rand(12), ct = new Uint8Array(await S.encrypt({ name: "AES-GCM", iv }, await aesKey(k), bytes));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
  }
  root.Lock = { b64, unb64, rand, seal, unseal, aesKey, importPriv, createUser, readCode, wrapFor, unlock, openSlot, openFile, sealFile };
})(globalThis);
