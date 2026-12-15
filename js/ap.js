// ==========================================================================
// 📚 ap.js 目錄
//   1. 系統初始化與共用工具（切換分頁、關閉視窗、圖片放大）
//   2. 跨店出貨查詢（經緯度計算、分店卡片、撥電話）
//   3. 贈品活動查詢（第一頁：搜尋與下拉選單）
//   4. 家電商品查詢（第二頁：搜尋與三層下拉選單）
//   5. 商品卡片產生器 renderGiftCards（兩頁共用）
//   6. 條碼與 QR Code 視窗
//
// 📌 依賴（定義在 index.html 與其他 js 檔）：
//   rawData / smartRawData / storeDatabase / feeDatabase
//   showShippingModal(name)  ← 定義在 stor.js
// ==========================================================================


// ==========================================================================
// ⚙️ 1. 系統初始化與共用工具
// ==========================================================================

// 網頁載入完成後，先把兩頁的「分類」下拉選單填好
document.addEventListener("DOMContentLoaded", function () {
    initCategoryDropdown();   // 第一頁分類
    initSmartCats();          // 第二頁分類
    initCompareUI();          // 比較功能（底部比較列與視窗）
    initCartUI();             // 購買清單（勾選多樣商品，一次依序掃條碼）
});

// 切換分頁：隱藏全部內容 → 取消所有按鈕高亮 → 顯示目標頁並高亮按下的按鈕
function switchPage(evt, tabId) {
    const contents = document.getElementsByClassName("tab-content");
    for (let i = 0; i < contents.length; i++) {
        contents[i].classList.remove("active");
        contents[i].style.display = "none";
    }
    const btns = document.getElementsByClassName("tab-btn");
    for (let i = 0; i < btns.length; i++) { btns[i].classList.remove("active"); }

    const target = document.getElementById(tabId);
    target.classList.add("active");
    target.style.display = "block";
    evt.currentTarget.classList.add("active");
}

// 關閉彈出視窗（全站唯一一份）
// 有傳 id → 關閉該視窗；沒傳 id → 關閉所有視窗（避免舊程式 closeModal() 沒帶參數而出錯）
function closeModal(id) {
    if (id) {
        const el = document.getElementById(id);
        if (el) el.style.display = "none";
    } else {
        document.querySelectorAll(".modal").forEach(m => m.style.display = "none");
    }
}

// 點圖片放大
function zoomImg(url, el) {
    if (!url) return;
    if (typeof openLightbox === "function") {   // 新版：可縮放燈箱（見第 7 節）
        // 從卡片點開：同一張卡的所有圖片排成一組，可用 ◀ ▶ 或左右滑動換下一張
        const box = el && el.closest(".product-images");
        const srcs = box ? [...box.querySelectorAll("img[data-zoom]")].map(i => i.dataset.zoom) : [url];
        const list = srcs.map((src, i) => ({ src, title: srcs.length > 1 ? `第 ${i + 1} / ${srcs.length} 張` : "" }));
        openLightbox(list, Math.max(0, srcs.indexOf(url)));
        return;
    }
    document.getElementById("zoomedImg").src = url;
    document.getElementById("imgOverlay").style.display = "flex";
}


// ==========================================================================
// 📍 2. 跨店出貨查詢（第三頁）
// ==========================================================================

// 計算兩組經緯度的直線距離（公里），Haversine 公式
function getDistKM(lat1, lon1, lat2, lon2) {
    const p = 0.017453292519943295;   // π / 180，角度轉弧度
    const c = Math.cos;
    const a = 0.5 - c((lat2 - lat1) * p) / 2
            + c(lat1 * p) * c(lat2 * p) * (1 - c((lon2 - lon1) * p)) / 2;
    return 12742 * Math.asin(Math.sqrt(a));   // 12742 = 地球直徑(km)
}

// 主流程：地址 → 經緯度（OpenStreetMap）→ 排序 → 顯示最近 3 間分店
async function calculateNearest() {
    let addr = document.getElementById("custAddr").value.trim();
    const resDiv = document.getElementById("finalResultList");

    if (!addr) { alert("請輸入地址"); return; }
    if (storeDatabase.length === 0) {
        resDiv.innerHTML = "<p style='color:red;'>⚠️ 尚未載入分店資料（請檢查 stor.js）</p>";
        return;
    }

    resDiv.innerHTML = "<p style='color:#666;'>🔍 計算中，請稍候...</p>";

    // 地址沒寫「台灣」就自動補上，提高定位準確度
    if (!addr.includes("台灣") && !addr.includes("台")) { addr = "台灣 " + addr; }

    try {
        const resp = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(addr)}&limit=3`);
        const data = await resp.json();

        if (data.length === 0) {
            resDiv.innerHTML = "<p style='color:red;'>❌ 找不到該地址，請輸入更具體的路名或區名</p>";
            return;
        }

        const uLat = parseFloat(data[0].lat);
        const uLng = parseFloat(data[0].lon);

        // 每間分店算距離 → 由近到遠排序 → 只取前三間
        const topThree = storeDatabase
            .map(s => ({ ...s, dist: getDistKM(uLat, uLng, s.lat, s.lng) }))
            .sort((a, b) => a.dist - b.dist)
            .slice(0, 3);

        let html = "";
        topThree.forEach((s, index) => {
            const prefix = index === 0 ? `🏆 最近分店：${s.name}` : `🏪 鄰近分店：${s.name}`;
            const googleMapUrl = `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`;

            html += `
            <div class="store-result-card">
                <div class="store-header">${prefix} <span style="font-size:0.9rem; color:#666; font-weight:normal;">(約 ${s.dist.toFixed(1)} km)</span></div>
                <div class="store-address">📍 ${s.addr}</div>
                <div class="store-btn-row">
                    <button class="store-action-btn btn-call" onclick="askBeforeCall('${s.name}')">📞 撥電話</button>
                    <button class="store-action-btn btn-nav" onclick="window.open('${googleMapUrl}', '_blank')">🗺️ 導航</button>
                    <button class="store-action-btn btn-fee-trigger" onclick="showShippingModal('${s.name}')">💰 跨區費</button>
                </div>
            </div>`;
        });
        resDiv.innerHTML = html;

    } catch (e) {
        resDiv.innerHTML = "<p style='color:red;'>⚠️ 連線失敗，請檢查網路狀態。</p>";
    }
}

// 撥電話前先確認（桌機可直接看號碼後按取消）
function askBeforeCall(storeName) {
    const store = storeDatabase.find(s => s.name === storeName);
    if (!store) return;
    const confirmDial = confirm(`【${store.name}】\n電話號碼為： ${store.phone}\n\n是否要立即撥打此電話？\n(若要用公司桌機撥號，直接看上方號碼輸入即可，請按取消)`);
    if (confirmDial) { location.href = `tel:${store.phone.replace(/-/g, "")}`; }
}

// 舊版運費視窗（讀 storeDatabase 內的 feeDetail）
// ※ 目前分店卡片按鈕用的是 stor.js 的 showShippingModal；此函式保留備用
function showFeeDetail(storeName) {
    const store = storeDatabase.find(s => s.name === storeName);
    const feeText = store ? store.feeDetail : "暫無該店詳細運費資料。";
    document.getElementById("feeTitle").innerText = `【${storeName}】運費標準`;
    document.getElementById("feeContent").innerHTML =
        `<div style='background:#fff; padding:15px; border-radius:10px; line-height:1.6;'>${feeText}</div>`;
    document.getElementById("feeOverlay").style.display = "flex";
}


// ==========================================================================
// 🔎 3. 贈品活動查詢（第一頁，資料：rawData）
// ==========================================================================

// 共用：型號 / 品牌 / 名稱 任一包含關鍵字就算符合（不分大小寫）
function matchTerm(d, term) {
    return (d.model && d.model.toUpperCase().includes(term))
        || (d.brand && d.brand.toUpperCase().includes(term))
        || (d.name  && d.name.toUpperCase().includes(term));
}

// 填入「分類」下拉選單（去除重複）
function initCategoryDropdown() {
    const catSelect = document.getElementById("categorySelect");
    if (!catSelect) return;
    const cats = [...new Set(rawData.map(d => d.cat))];
    catSelect.innerHTML = '<option value="">-- 1. 選擇分類 --</option>';
    cats.forEach(c => { catSelect.innerHTML += `<option value="${c}">${c}</option>`; });
}

// 選了分類後，更新「品牌」下拉選單
function updateBrands() {
    const catVal = document.getElementById("categorySelect").value;
    const brandSelect = document.getElementById("brandSelect");
    brandSelect.innerHTML = '<option value="">-- 2. 選擇品牌 --</option>';
    if (!catVal) { brandSelect.disabled = true; return; }

    const brands = [...new Set(rawData.filter(d => d.cat === catVal).map(d => d.brand))];
    brands.forEach(b => { brandSelect.innerHTML += `<option value="${b}">${b}</option>`; });
    brandSelect.disabled = false;
}

// 選了品牌後，顯示符合的卡片
function showGiftsBySelect() {
    const catVal = document.getElementById("categorySelect").value;
    const brandVal = document.getElementById("brandSelect").value;
    if (!brandVal) return;
    const results = rawData.filter(d => d.cat === catVal && d.brand === brandVal);
    renderGiftCards(results, document.getElementById("giftContainer"));
}

// 關鍵字搜尋
function searchModel() {
    const term = document.getElementById("searchInput").value.trim().toUpperCase();
    if (term === "") { alert("請輸入型號關鍵字"); return; }
    const box = document.getElementById("giftContainer");
    const giftHits  = rawData.filter(d => matchTerm(d, term));
    // 第一頁搜尋也一併找第二頁「家電商品」的型號，懶人一個框就能查
    const smartHits = (typeof smartRawData !== "undefined") ? sortByCapacity(smartRawData.filter(d => matchTerm(d, term))) : [];

    if (giftHits.length === 0 && smartHits.length === 0) { renderGiftCards([], box); return; }

    const head = (txt, n) => `<div style="margin:14px 4px 8px; font-weight:bold; color:#3b71db; font-size:1rem;">${txt}（${n} 筆）</div>`;
    box.innerHTML =
        (giftHits.length  ? head("🎁 贈品活動", giftHits.length)  + '<div id="giftHitsBox"></div>'  : "") +
        (smartHits.length ? head("⚡ 家電商品", smartHits.length) + '<div id="smartHitsBox"></div>' : "");
    if (giftHits.length)  renderGiftCards(giftHits,  document.getElementById("giftHitsBox"));
    if (smartHits.length) renderGiftCards(smartHits, document.getElementById("smartHitsBox"));
}
function handleKeyPress(event) { if (event.key === "Enter") searchModel(); }


// ==========================================================================
// ⚡ 4. 家電商品查詢（第二頁，資料：smartRawData，分類→品牌→規格）
// ==========================================================================

function initSmartCats() {
    const catSelect = document.getElementById("smartCatSelect");
    if (!catSelect) return;
    const cats = [...new Set(smartRawData.map(d => d.cat))];
    catSelect.innerHTML = '<option value="">-- 1. 選擇分類 --</option>';
    cats.forEach(c => { catSelect.innerHTML += `<option value="${c}">${c}</option>`; });
}

// 選分類 → 更新品牌
function updateSmartTypes() {
    const catVal = document.getElementById("smartCatSelect").value;
    const brandSelect = document.getElementById("smartBrandSelectSub");
    brandSelect.innerHTML = '<option value="">-- 2. 選擇品牌 --</option>';
    if (!catVal) { brandSelect.disabled = true; return; }

    const brands = [...new Set(smartRawData.filter(d => d.cat === catVal).map(d => d.brand))];
    brands.forEach(b => { brandSelect.innerHTML += `<option value="${b}">${b}</option>`; });
    brandSelect.disabled = false;
}

// 選品牌 → 更新規格
function updateSmartSpecs() {
    const catVal = document.getElementById("smartCatSelect").value;
    const brandVal = document.getElementById("smartBrandSelectSub").value;
    const specSelect = document.getElementById("smartSpecSelect");
    specSelect.innerHTML = '<option value="">-- 3. 選擇規格 --</option>';
    if (!brandVal) { specSelect.disabled = true; return; }

    const specs = [...new Set(smartRawData.filter(d => d.cat === catVal && d.brand === brandVal).map(d => d.spec))];
    specs.forEach(s => { specSelect.innerHTML += `<option value="${s}">${s}</option>`; });
    specSelect.disabled = false;
}

// 選規格 → 顯示卡片
function showSmartGiftsBySelect() {
    const catVal = document.getElementById("smartCatSelect").value;
    const brandVal = document.getElementById("smartBrandSelectSub").value;
    const specVal = document.getElementById("smartSpecSelect").value;
    if (!specVal) return;
    const results = sortByCapacity(smartRawData.filter(d => d.cat === catVal && d.brand === brandVal && d.spec === specVal));
    renderGiftCards(results, document.getElementById("smartGiftContainer"));
}

// 關鍵字搜尋
function searchSmartModel() {
    const term = document.getElementById("smartSearchInput").value.trim().toUpperCase();
    if (term === "") { alert("請輸入型號關鍵字"); return; }
    renderGiftCards(sortByCapacity(smartRawData.filter(d => matchTerm(d, term))), document.getElementById("smartGiftContainer"));
}
// 冰箱 / 冷凍櫃依容量(公升)、洗衣機 / 乾衣機依公斤數由小到大排列
//   容量取自規格的「有效容積 / 容量 / 洗衣 / 烘衣」，沒有就從名稱抓「331L、15kg」這類數字
//   同容量（同款不同色）維持原本順序；其他分類不動
const CAP_SORT_CATS = ["冰箱", "冷凍櫃", "洗衣機"];
function capacityOf(g) {
    const strip = v => String(v || "").replace(/<[^>]*>/g, "");
    const specs = g.specs || [];
    for (const l of ["有效容積", "總容量", "容量", "洗衣", "烘衣", "乾衣"]) {
        const sp = specs.find(x => x.label === l && x.value !== "");
        if (sp) { const v = parseFloat(strip(sp.value)); if (!isNaN(v)) return v; }
    }
    const m = strip(g.name).match(/(\d+(?:\.\d+)?)\s*(L|公升|kg|公斤)/i);
    return m ? parseFloat(m[1]) : Infinity;
}
function sortByCapacity(list) {
    const catOrder = [...new Set(list.map(g => g.cat))];
    return list.map((g, i) => ({ g, i, c: CAP_SORT_CATS.includes(g.cat) ? capacityOf(g) : 0 }))
        .sort((a, b) => catOrder.indexOf(a.g.cat) - catOrder.indexOf(b.g.cat) || a.c - b.c || a.i - b.i)
        .map(x => x.g);
}
function handleSmartKeyPress(event) { if (event.key === "Enter") searchSmartModel(); }


// ==========================================================================
// 🎨 5. 商品卡片產生器（兩頁共用）
// ==========================================================================

// QR 視窗內的說明文字（用真正的換行，視窗會以 pre-line 顯示）
const QR_HINTS = {
    activity: "請引導客人掃描前往登錄",
    tax: "請掃描 QR Code 進入退稅頁面\n申請貨物稅補助請準備以下資料:\n1.發票   2.存摺\n3.身分證  4.保證書\n※備註:請放在一起拍成一張照片上傳",
    old: "請掃描 QR Code 進入補助頁面\n申請舊機補助請準備以下資料:\n1.發票   2.存摺   3.身分證\n4.保證書  5.電費單\n6.回收單  7.能源效率表",
    scan: "供客人現場掃描"
};

// 把 "$1000" 這類金額包成紅字
function highlightPrice(text) {
    return text ? text.replace(/(\$\d+)/g, '<span class="price-red">$1</span>') : "";
}

// 產生「規格表格」HTML（兩欄格線）
//   - value 為空字串 → 當作小標題，橫跨兩欄
//   - label 為「運費資訊」→ 紅字，上方加分隔線
//   - 其他 → 左灰（項目）右藍（內容）
function buildSpecsHtml(specs) {
    let html = '<div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 5px 15px; margin: 10px 0; font-size: 0.9rem;">';

    if (Array.isArray(specs)) {
        specs.forEach(s => {
            if (s.label === "運費資訊") {
                html += `<div style="grid-column: span 2; font-weight: bold; margin-top: 5px; border-top: 1px solid #ddd; padding-top: 5px; color: #d9534f;">${s.label}: ${s.value}</div>`;
            } else if (s.value === "") {
                html += `<div style="grid-column: span 2; font-weight: bold; margin-top: 5px; color: #333; border-bottom: 1px solid #ddd; padding-bottom: 2px;">${s.label}</div>`;
            } else {
                const val = s.value ? s.value.toString().replace(/\n/g, "<br>") : "";
                html += '<div style="display: flex; gap: 4px; overflow: hidden;">'
                      + '<span style="color: #666; white-space: nowrap;">' + s.label + ':</span>'
                      + '<span style="color: #007bff; font-weight: bold; word-break: break-all;">' + val + '</span>'
                      + '</div>';
            }
        });
    }
    return html + "</div>";
}

// 決定第 i 顆條碼按鈕要顯示什麼文字
// 優先順序：① 資料內的 customLabels → ② 依分類 / 品牌的固定順序 → ③ 依 type 判斷
function getBarcodeLabel(g, i) {
    // ① 自訂標籤
    if (g.customLabels && g.customLabels[i]) return g.customLabels[i];

    // ② 依分類套用固定順序的標籤；不夠長就用預設
    const defaultLabel = `🛒 結帳條碼(${i + 1})`;
    let label = defaultLabel;

    if (g.cat === "DM尾牙") {
        if (g.brand && g.brand.includes("電視")) {
            label = ["🎁 贈品", "➖ 品牌負載", "🎧 加碼贈品", "🚚 免運$10", "💰 收費$10"][i] || defaultLabel;
        } else if (g.brand === "冷氣") {
            label = ["🎁 贈品", "🚚 免運$100"][i] || defaultLabel;
        } else {
            label = ["🎁 贈品", "🚚 免運$10", "💰 收費$10"][i] || defaultLabel;
        }
    } else if (g.cat === "常用條碼") {
        label = ["🧾 主條碼", "🚚 免運$10", "💰 收費$10"][i] || defaultLabel;
    } else if (g.cat === "國際夏日有禮賞") {
        label = ["🎁 贈品", "🎁 贈品", "🚚 免運$10", "💰 收費$10"][i] || defaultLabel;
    }

    // ③ 還是預設的話，改看資料的 type
    if (label === defaultLabel) {
        const typeLabels = {
            gift: "🎁 贈品條碼",
            shipping: "🚚 免運$100",
            shipping1: "🚚 免運$10",
            shipping2: "🚚 收費$10",
            shipping3: "📦 商品條碼"
        };
        label = typeLabels[g.type] || defaultLabel;
    }
    return label;
}

// 產生條碼按鈕群
function buildBarcodeButtons(g) {
    if (!Array.isArray(g.barcode)) return "";
    const btnStyle = 'style="background-color: #374151; color: white; font-weight: bold; border-radius: 8px; padding: 8px 12px; border: none; cursor: pointer; margin-right: 5px; margin-bottom: 5px;"';
    let html = "";
    g.barcode.forEach((code, i) => {
        if (!code) return;   // 空條碼略過
        html += `<button class="action-btn" ${btnStyle} onclick="zoomBarcode('${code}')">${getBarcodeLabel(g, i)}</button>`;
    });
    return html;
}

// 產生卡片底部的連結按鈕（活動 / 退稅 / 補助 / 全本目錄 / 單台介紹）
//   全部都用 showInteractiveQr：客人掃 QR ＋ 服務人員直接點開網頁
//   （showQrCode 為純 QR 版，目前沒有按鈕使用，保留備用）
function buildLinkButtons(g) {
    let html = "";
    if (g.qrUrl)
        html += `<button class="action-btn btn-activity" onclick="showInteractiveQr('${g.qrUrl}','官方活動官網',QR_HINTS.activity)">📱 活動</button>`;
    if (g.taxUrl)
        html += `<button class="action-btn btn-tax" onclick="showInteractiveQr('${g.taxUrl}','貨物稅退稅申請',QR_HINTS.tax)">💰 退稅</button>`;
    if (g.oldUrl)
        html += `<button class="action-btn btn-old" onclick="showInteractiveQr('${g.oldUrl}','節能舊機補助',QR_HINTS.old)">♻️ 補助</button>`;
    if (g.catalogUrl)
        html += `<button class="action-btn" style="background-color: #1e3a8a; color: white;" onclick="showInteractiveQr('${g.catalogUrl}','📖 原廠全本目錄',QR_HINTS.scan)">📖 全本目錄</button>`;
    if (g.productUrl)
        html += `<button class="action-btn" style="background-color: #0369a1; color: white;" onclick="showInteractiveQr('${g.productUrl}','🌐 此台商品介紹',QR_HINTS.scan)">🌐 單台介紹</button>`;
    return html;
}

// 收合卡片的標題文字：商品用名稱第一行（含顏色），常用條碼 / 活動用前兩行
function foldTitle(g) {
    const lines = plainText(g.name).split("\n").map(s => s.trim()).filter(Boolean);
    if (!lines.length) return g.model || "";
    const isProduct = Array.isArray(g.specs) && g.specs.length > 0;
    if (!isProduct) return lines.slice(0, 2).join(" ");
    const color = compareColor(g);   // 名稱第一行沒顏色時補上，同款不同色才分得出來
    return color && !lines[0].includes(color) ? `${lines[0]} (${color})` : lines[0];
}
// 全部展開 / 全部收合（只動同一個結果區塊裡的卡片）
function foldAll(btn, open) {
    const box = btn.closest(".fold-tools").parentElement;
    box.querySelectorAll(":scope > details.fold-card").forEach(d => d.open = open);
}

// 主函式：把符合的資料畫成卡片，放進指定容器
//   matches   ：符合條件的資料陣列
//   container ：要放卡片的元素（不傳則用第一頁的 giftContainer）
function renderGiftCards(matches, container) {
    const target = container || document.getElementById("giftContainer");
    target.innerHTML = "";

    if (matches.length === 0) {
        target.innerHTML = "<p style='color:#888; text-align:center;'>❌ 找不到符合的資料</p>";
        return;
    }

    // 多筆時先收合，只顯示標題列；點標題列可展開 / 收合（只有 1 筆就直接展開）
    const startOpen = matches.length === 1;
    let html = "";
    if (matches.length > 1) {
        html += `
        <div class="fold-tools">
            <span>共 ${matches.length} 筆，點標題可展開</span>
            <button type="button" onclick="foldAll(this, true)">全部展開</button>
            <button type="button" onclick="foldAll(this, false)">全部收合</button>
        </div>`;
    }
    matches.forEach(g => {
        const name = highlightPrice(g.name);
        const desc = highlightPrice(g.desc);
        const imgStyle = 'width:60%; border:1px solid #eee; border-radius:8px; padding:5px;';

        html += `
        <details class="fold-card"${startOpen ? " open" : ""}>
            <summary class="fold-head">
                ${g.img ? `<img src="${g.img}" class="fold-thumb" onerror="this.style.display='none'">` : ""}
                <span class="fold-title">
                    <span class="fold-tag">[${g.brand}-${g.cat}]</span>
                    ${escHtml(foldTitle(g))}
                </span>
                <span class="fold-arrow">▼</span>
            </summary>
        <div class="gift-card">
            <div class="card-checks">${buildBuyBox(g)}${buildCompareBox(g)}</div>
            <div class="product-images" style="display:flex; flex-direction:column; gap:10px; align-items:center;">
                ${g.img ? `<img src="${g.img}" class="gift-img" data-zoom="${g.img}" onclick="zoomImg('${g.img}', this)" onerror="this.src='https://via.placeholder.com/90?text=無圖片'">` : ""}
                ${g.giftImg ? `<img src="${g.giftImg}" class="gift-img" style="${imgStyle}" data-zoom="${g.giftImg}" onclick="zoomImg('${g.giftImg}', this)">` : ""}
                ${g.giftImg2 ? `<img src="${g.giftImg2}" class="gift-img" style="${imgStyle}" data-zoom="${g.giftImg2}" onclick="zoomImg('${g.giftImg2}', this)">` : ""}
                ${g.giftImg3 ? `<img src="${g.giftImg3}" class="gift-img" style="${imgStyle}" data-zoom="${g.giftImg3}" onclick="zoomImg('${g.giftImg3}', this)">` : ""}
            </div>
            <div class="gift-info">
                <h4><span style="color:var(--model-blue);">[${g.brand}-${g.cat}]</span>${name}</h4>
                <p>${desc}</p>
                ${buildSpecsHtml(g.specs)}
                ${buildWarrantyBox(g)}
                <div class="action-btns">
                    ${buildBarcodeButtons(g)}
                    ${buildLinkButtons(g)}
                </div>
            </div>
        </div>
        </details>`;
    });

    target.innerHTML = html;   // 一次寫入，比逐筆 += 更快
    syncCompareBoxes();        // 讓已勾選的商品在重新搜尋後仍保持勾選
    syncBuyBoxes();
    syncWarrantyBoxes();
}


// ==========================================================================
// 🔲 6. 條碼與 QR Code 視窗
// ==========================================================================

// 條碼放大：預設 EAN13，若碼長不符會報錯，則自動改用 CODE128 避免整個視窗壞掉
function zoomBarcode(code) {
    document.getElementById("barcodeModal").style.display = "flex";
    document.getElementById("barcodeNumBlue").innerText = code;

    const opts = { width: 3, height: 100, displayValue: true, fontSize: 24, textMargin: 0, margin: 0 };
    try {
        JsBarcode("#barcodeCanvas", code, { ...opts, format: "EAN13" });
    } catch (e) {
        JsBarcode("#barcodeCanvas", code, { ...opts, format: "CODE128" });
    }
}

// 內部共用：產生 QR Code 並填入標題與說明（兩種視窗都用它）
function fillQrDialog(url, title, hintHtml) {
    document.getElementById("qrTitle").innerText = title;
    document.getElementById("qrHint").innerHTML = hintHtml;

    const canvas = document.getElementById("qrCodeCanvas");
    canvas.innerHTML = "";   // 清掉上一次的 QR
    new QRCode(canvas, {
        text: url,
        width: 180,
        height: 180,
        colorDark: "#000000",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
    });
    document.getElementById("qrCodeOverlay").style.display = "flex";
}

// 【簡易版】只給客人掃描（例如：官方活動）
function showQrCode(url, title, hint) {
    fillQrDialog(url, title,
        `<div style="color:#555; line-height:1.6; white-space:pre-line;">${hint}</div>`);
}

// 【互動版】客人掃 QR ＋ 服務人員按按鈕直接開網頁
// 用於：退稅、舊機補助、全本目錄、單台介紹
function showInteractiveQr(url, title, hint) {
    fillQrDialog(url, title, `
        <div style="margin-bottom:12px; color:#555; line-height:1.5; white-space:pre-line;">${hint}</div>
        <hr style="border:0; border-top:1px solid #ddd; margin:12px 0;">
        <button onclick="window.open('${url}', '_blank'); closeModal('qrCodeOverlay');"
                style="width:100%; padding:13px; background-color:#333; color:white; border:none; border-radius:8px; font-size:1rem; font-weight:bold; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;">
            🔗 服務人員直接點此開啟網頁
        </button>`);
}


// ==========================================================================
// ⚖️ 7. 商品比較功能（客人勾選幾款 → 並排比較尺寸／容量／耗電／功能）
//   - 每張有規格的商品卡右上角會有「⚖️ 比較」勾選框
//   - 勾選狀態只存在記憶體：按 F5 重整就全部清除，也可按「清除全部」
//   - 換頁、重新搜尋後，已勾選的商品仍保留，所以可以分次搜尋不同型號再一起比
//   - 本段自帶 CSS 與視窗，不需要修改 index.html
// ==========================================================================
const COMPARE_MAX = 4;              // 最多同時比較幾款（手機畫面放不下太多）
const CMP_TOP_LABELS = ["年耗電(度)", "能源效率", "運費資訊"];   // 這些規格不屬於任何小標題區塊
const compareRegistry = {};         // key → 商品資料（畫卡片時登記，供比較使用）
let compareSelected = [];           // 目前勾選的 key，順序＝勾選順序
let compareOnlyDiff = false;        // 「只看差異」開關

// ---- 小工具 ----
// HTML → 純文字（<br>、</div> 轉成換行）
function plainText(html) {
    return String(html || "")
        .replace(/<br\s*\/?>/gi, "\n").replace(/<\/div>/gi, "\n")
        .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ")
        .replace(/[ \t]+\n/g, "\n").replace(/\n\s*\n+/g, "\n").trim();
}
// 跳脫 HTML，避免資料中的符號破壞表格
function escHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
// 每台商品的唯一代號：型號 + 料號（同型號不同顏色料號不同）
function compareKey(g) {
    const code = ((g.name || "").match(/40-\d{6}-\d{3}/) || [])[0];
    return ((g.model || "item") + "_" + (code || plainText(g.name).slice(0, 20))).replace(/[^\w一-龥-]/g, "_");
}
// 從名稱抓顏色，例如 (冰霧銀)；跳過「台灣製、無邊框鋼板、贈…」這類括號
function compareColor(g) {
    const groups = [...plainText(g.name).matchAll(/\(([^()]+)\)/g)].map(m => m[1]);
    return groups.find(s => !/製|板|框|贈|^\d|^\*/.test(s)) || "";
}
function compareTitle(g) { return (g.model || "") + (compareColor(g) ? "\n" + compareColor(g) : ""); }

// ---- 商品卡片上的勾選框（由 renderGiftCards 呼叫）----
function buildCompareBox(g) {
    if (!Array.isArray(g.specs) || g.specs.length === 0) return "";   // 沒規格資料就不能比
    const key = compareKey(g);
    compareRegistry[key] = g;
    return `<label class="cmp-box"><input type="checkbox" data-cmpkey="${key}" onchange="toggleCompare(this)"> ⚖️ 比較</label>`;
}

// ---- 勾選 / 取消 ----
function toggleCompare(el) {
    const key = el.dataset.cmpkey;
    if (el.checked) {
        if (compareSelected.length >= COMPARE_MAX) {
            el.checked = false;
            alert(`最多同時比較 ${COMPARE_MAX} 款，請先取消其中一款`);
            return;
        }
        if (!compareSelected.includes(key)) compareSelected.push(key);
    } else {
        compareSelected = compareSelected.filter(k => k !== key);
    }
    updateCompareBar();
}
// 讓畫面上所有卡片的勾選框與 compareSelected 一致（重新搜尋後也能保持勾選）
function syncCompareBoxes() {
    document.querySelectorAll("input[data-cmpkey]").forEach(el => {
        el.checked = compareSelected.includes(el.dataset.cmpkey);
    });
}
// 更新底部比較列（0 款時隱藏）
function updateCompareBar() {
    const bar = document.getElementById("cmpBar");
    if (!bar) return;
    const n = compareSelected.length;
    document.getElementById("cmpCount").innerText = n;
    document.getElementById("cmpGo").disabled = n < 2;
    document.getElementById("cmpGo").innerText = n < 2 ? "再選 1 款即可比較" : "開始比較";
    bar.style.display = n > 0 ? "flex" : "none";
    if (typeof updateCartBtn === "function") updateCartBtn();
    document.body.style.paddingBottom = n > 0 ? "70px" : "";   // 避免底部列蓋住最後一張卡片
}
// 從比較表移除單一款
function removeFromCompare(key) {
    compareSelected = compareSelected.filter(k => k !== key);
    syncCompareBoxes();
    updateCompareBar();
    renderCompare();
}
// 清除全部比較
function clearCompare() {
    compareSelected = [];
    syncCompareBoxes();
    updateCompareBar();
    closeModal("compareModal");
}
function openCompare() {
    if (compareSelected.length < 2) return;
    renderCompare();
    document.getElementById("compareModal").style.display = "flex";
}
function toggleOnlyDiff(checked) { compareOnlyDiff = checked; renderCompare(); }

// ---- 把一台商品整理成「項目 → 內容」的對照表 ----
function compareRowsOf(g) {
    const rows = new Map();
    const nameText = plainText(g.name);
    // 贈品、登錄回饋金（從名稱文字抓）
    const gifts = [...nameText.matchAll(/\(贈\)([^\n]+)/g)].map(m => m[1]);
    rows.set("贈品", gifts.length ? gifts.join("\n") : "—");
    const reg = nameText.match(/登錄送(\$\d+)元/);
    rows.set("登錄回饋金", reg ? reg[1] : "無");
    // 規格：空值的項目是「小標題」(機器尺寸、包裝箱尺寸、容量規格…)，後面的項目會掛在它底下
    let section = "";
    (g.specs || []).forEach(s => {
        const label = plainText(s.label);                 // 標籤可能夾 HTML（例如紅字的「開蓋後高」），先去掉
        if (s.value === "") { section = label; return; }
        if (CMP_TOP_LABELS.includes(label)) section = "";
        let key = section ? `${section}・${label}` : label;
        for (let n = 2; rows.has(key); n++) key = `${section ? section + "・" : ""}${label}(${n})`;   // 同名項目（如兩個「寬」）不互相覆蓋
        rows.set(key, plainText(String(s.value)));
    });
    rows.set("功能特色", plainText(g.desc) || "—");
    return rows;
}

// ---- 畫出比較表 ----
function renderCompare() {
    const body = document.getElementById("cmpBody");
    const items = compareSelected.map(k => ({ key: k, g: compareRegistry[k] })).filter(x => x.g);
    document.getElementById("cmpOnlyDiff").checked = compareOnlyDiff;
    if (items.length < 2) {
        body.innerHTML = `<p style="padding:24px; text-align:center; color:#888;">至少要選 2 款才能比較，請回到列表勾選。</p>`;
        return;
    }
    const maps = items.map(x => compareRowsOf(x.g));
    // 所有商品的項目聯集（維持出現順序；「贈品」在最前、「功能特色」在最後）
    const labels = [];
    maps.forEach(m => m.forEach((_, k) => { if (!labels.includes(k)) labels.push(k); }));
    // 固定列順序：贈品 → 尺寸 → 耗電/能效 → 容量 → 重量 → 其他 → 運費 → 功能；容量細項也有固定順序
    const SUB_ORDER = ["有效容積", "冷藏室", "冷凍室", "上層冷凍室", "下層冷凍室", "製冰室", "蔬果室", "新鮮急凍結", "-3℃微凍結室"];
    const rank = l => {
        if (l === "贈品") return 0; if (l === "登錄回饋金") return 1;
        if (l.startsWith("機器尺寸")) return 2; if (l.startsWith("包裝箱尺寸")) return 3;
        if (l.startsWith("年耗電")) return 4; if (l.startsWith("能源效率")) return 5;
        if (l.startsWith("容量規格")) return 6; if (l.startsWith("洗/烘重量")) return 7;
        if (l.startsWith("運費資訊")) return 9; if (l === "功能特色") return 10;
        return 8;
    };
    const sub = l => { const i = SUB_ORDER.indexOf(l.split("・")[1]); return i < 0 ? 99 : i; };
    const ordered = labels.concat(["贈品", "登錄回饋金", "功能特色"].filter(l => !labels.includes(l)))
        .map((l, i) => ({ l, i })).sort((a, b) => rank(a.l) - rank(b.l) || sub(a.l) - sub(b.l) || a.i - b.i).map(x => x.l);

    let html = `<table class="cmp-table"><thead><tr><th class="cmp-label"></th>`;
    items.forEach(x => {
        html += `<th>
            ${x.g.img
                ? `<img src="${escHtml(x.g.img)}" class="cmp-img" title="點擊放大" onclick="openCompareLightbox('${x.key}')" onerror="cmpImgFail(this)"><div class="cmp-zoomhint">🔍 點圖放大</div>`
                : `<div class="cmp-noimg">無圖片</div>`}
            <div class="cmp-title">${escHtml(compareTitle(x.g)).replace(/\n/g, "<br>")}</div>
            <div class="cmp-acts">${buildBuyBox(x.g)}<button class="cmp-remove" onclick="removeFromCompare('${x.key}')">✕ 移除</button></div>
        </th>`;
    });
    html += `</tr></thead><tbody>`;

    ordered.forEach(label => {
        const vals = maps.map(m => m.has(label) ? m.get(label) : "—");
        if (vals.every(v => v === "—" || v === "無")) return;          // 全部都沒有的項目不顯示
        const diff = new Set(vals).size > 1;
        if (compareOnlyDiff && !diff && label !== "功能特色") return;    // 「只看差異」模式
        // 年耗電：數字最小者標綠色（最省電）
        let bestIdx = -1;
        if (label === "年耗電(度)" && diff) {
            const nums = vals.map(v => parseFloat(v));
            if (nums.every(n => !isNaN(n))) bestIdx = nums.indexOf(Math.min(...nums));
        }
        html += `<tr class="${diff && label !== "功能特色" ? "cmp-diff" : ""}"><td class="cmp-label">${escHtml(label)}</td>`;
        vals.forEach((v, i) => {
            html += `<td class="${i === bestIdx ? "cmp-best" : ""}">${escHtml(v)}${i === bestIdx ? " ✔最省電" : ""}</td>`;
        });
        html += `</tr>`;
    });
    html += `</tbody></table>`;
    body.innerHTML = html;
    syncBuyBoxes();   // 比較視窗裡的「🛒 購買」也跟購買清單同步
}

// ---- 初始化：注入 CSS、底部比較列、比較視窗 ----
function initCompareUI() {
    const css = document.createElement("style");
    css.textContent = `
        .gift-card { position: relative; }
        .fold-card { background:#fff; border-radius:16px; border:1px solid #cfe0fb; box-shadow:0 4px 12px rgba(0,0,0,.08); overflow:hidden; }
        .fold-card > .gift-card { box-shadow:none; margin:0; border-radius:0; border-top:1px solid #eee; }
        .fold-head { display:flex; align-items:center; gap:10px; padding:12px 14px; background:#e8f1ff; cursor:pointer; list-style:none; user-select:none; -webkit-user-select:none; }
        .fold-head::-webkit-details-marker { display:none; }
        .fold-head::marker { content:""; }
        .fold-thumb { width:44px; height:44px; object-fit:contain; border-radius:8px; border:1px solid #eee; background:#fff; flex-shrink:0; }
        .fold-title { flex:1; min-width:0; font-weight:700; font-size:.98rem; color:#1d1d1f; line-height:1.35; }
        .fold-tag { display:block; font-size:.78rem; color:var(--model-blue); font-weight:600; }
        .fold-arrow { flex-shrink:0; color:#888; font-size:.85rem; transition:transform .2s; }
        .fold-card[open] .fold-arrow { transform:rotate(180deg); }
        .fold-card[open] > .fold-head { background:#d6e6ff; }
        .fold-tools { display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:.85rem; color:#666; }
        .fold-tools span { flex:1; }
        .fold-tools button { padding:6px 12px; border:1px solid #b3d7ff; background:#eef4ff; color:#0056b3; border-radius:8px; font-weight:600; cursor:pointer; }
        .gift-info h4 { padding-right: 84px; }
        .card-checks { position:absolute; top:10px; right:12px; display:flex; flex-direction:column; gap:6px; align-items:stretch; z-index:1; }
        .buy-box { display:flex; align-items:center; gap:4px; padding:4px 8px; background:#fff4e5; border:1px solid #ffc680; border-radius:8px; font-size:.8rem; font-weight:600; color:#b35c00; cursor:pointer; }
        .buy-box input { width:18px; height:18px; margin:0; }
        .cmp-box { display:flex; align-items:center; gap:4px; padding:4px 8px; background:#eef4ff; border:1px solid #b3d7ff; border-radius:8px; font-size:.8rem; font-weight:600; color:#0056b3; cursor:pointer; }
        .cmp-box input { width:18px; height:18px; margin:0; }
        #cmpBar { display:none; position:fixed; left:0; right:0; bottom:0; z-index:900; gap:8px; align-items:center; justify-content:center; padding:10px 12px; background:#fff; border-top:1px solid #ddd; box-shadow:0 -2px 10px rgba(0,0,0,.08); }
        #cmpBar button { padding:10px 14px; border:none; border-radius:10px; font-weight:bold; cursor:pointer; }
        #cmpGo { background:#007AFF; color:#fff; }
        #cmpGo:disabled { background:#b8c4d6; cursor:default; }
        #cmpClear { background:#eee; color:#333; }
        .cmp-panel { background:#fff; width:96%; max-width:900px; max-height:92vh; border-radius:16px; display:flex; flex-direction:column; overflow:hidden; }
        .cmp-head { display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between; padding:12px 14px; border-bottom:1px solid #eee; }
        .cmp-head button { padding:8px 12px; border:none; border-radius:8px; font-weight:bold; cursor:pointer; }
        #cmpBody { overflow:auto; padding-bottom:12px; }
        .cmp-table { border-collapse:collapse; width:100%; font-size:.88rem; }
        .cmp-table th, .cmp-table td { border-bottom:1px solid #eee; padding:8px 10px; vertical-align:top; min-width:120px; text-align:left; white-space:pre-line; }
        .cmp-table .cmp-label { position:sticky; left:0; min-width:84px; max-width:110px; background:#f7f7f9; color:#555; font-weight:600; z-index:1; }
        .cmp-table thead th { position:sticky; top:0; background:#fff; z-index:2; text-align:center; }
        .cmp-table thead th.cmp-label { z-index:3; }
        .cmp-table tr.cmp-diff td:not(.cmp-label) { background:#fff8e1; font-weight:600; }
        .cmp-table td.cmp-best { color:#28a745; }
        .cmp-table thead th { vertical-align:top; }
        .cmp-img { display:block; width:110px; height:110px; object-fit:contain; margin:0 auto 2px; border-radius:8px; border:1px solid #e3e3e8; background:#fff; cursor:zoom-in; }
        .cmp-noimg { width:110px; height:110px; margin:0 auto 6px; display:flex; align-items:center; justify-content:center; border:1px dashed #ccc; border-radius:8px; color:#aaa; font-size:.8rem; }
        .cmp-zoomhint { font-size:.7rem; color:#888; margin-bottom:6px; }
        #lbBox { display:none; position:fixed; inset:0; z-index:3000; background:rgba(0,0,0,.9); touch-action:none; user-select:none; -webkit-user-select:none; overflow:hidden; }
        #lbStage { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; }
        #lbImg { max-width:92vw; max-height:78vh; object-fit:contain; transform-origin:50% 50%; will-change:transform; cursor:grab; -webkit-user-drag:none; border-radius:6px; background:#fff; }
        #lbImg.grabbing { cursor:grabbing; }
        #lbTop { position:absolute; top:0; left:0; right:0; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 12px; color:#fff; z-index:2; pointer-events:none; }
        #lbTop > * { pointer-events:auto; }
        .lb-side { position:absolute; top:50%; transform:translateY(-50%); z-index:3; width:46px; height:70px; display:none; align-items:center; justify-content:center; font-size:1.4rem; padding:0 !important; }
        #lbSideL { left:6px; } #lbSideR { right:6px; }
        #lbTitle { font-weight:bold; font-size:.95rem; text-align:center; flex:1; padding:6px 10px; border-radius:10px; background:rgba(20,20,24,.72); }
        .lb-btn { background:rgba(20,20,24,.72); color:#fff; border:1px solid rgba(255,255,255,.35); border-radius:10px; min-width:42px; height:42px; font-size:1.1rem; font-weight:bold; cursor:pointer; padding:0 12px; }
        .lb-btn:active { background:rgba(255,255,255,.35); }
        #lbBottom { position:absolute; bottom:0; left:0; right:0; display:flex; flex-direction:column; align-items:center; gap:8px; padding:10px 12px 16px; z-index:2; pointer-events:none; }
        #lbBottom > * { pointer-events:auto; }
        #lbTools { display:flex; gap:8px; }
        #lbHint { color:#fff; font-size:.75rem; pointer-events:none; padding:4px 10px; border-radius:8px; background:rgba(20,20,24,.72); }
        #lbFail { color:#fff; display:none; }
        .cmp-title { font-size:.9rem; font-weight:bold; color:#0056b3; margin-bottom:6px; }
        .cmp-acts { display:flex; justify-content:center; align-items:center; gap:6px; flex-wrap:wrap; }
        .cmp-remove { padding:4px 8px; border:1px solid #ffccd2; background:#ffebe9; color:#ff3b30; border-radius:6px; font-size:.75rem; cursor:pointer; }
    `;
    document.head.appendChild(css);

    document.body.insertAdjacentHTML("beforeend", `
        <div id="cmpBar">
            <span>已選 <b id="cmpCount">0</b> 款</span>
            <button id="cmpGo" onclick="openCompare()" disabled>再選 1 款即可比較</button>
            <button id="cmpClear" onclick="clearCompare()">清除全部</button>
        </div>
        <div id="compareModal" class="modal" onclick="if(event.target===this) closeModal('compareModal')">
            <div class="cmp-panel">
                <div class="cmp-head">
                    <b>⚖️ 商品比較</b>
                    <label style="font-size:.85rem;"><input type="checkbox" id="cmpOnlyDiff" onchange="toggleOnlyDiff(this.checked)"> 只看差異</label>
                    <span>
                        <button style="background:#ffebe9; color:#ff3b30;" onclick="clearCompare()">取消全部比較</button>
                        <button style="background:#333; color:#fff;" onclick="closeModal('compareModal')">關閉</button>
                    </span>
                </div>
                <div id="cmpBody"></div>
            </div>
        </div>
        <div id="lbBox">
            <div id="lbStage"><img id="lbImg" alt="" draggable="false"><div id="lbFail">圖片載入失敗</div></div>
            <button class="lb-btn lb-side" id="lbSideL" onclick="lbStep(-1)">◀</button>
            <button class="lb-btn lb-side" id="lbSideR" onclick="lbStep(1)">▶</button>
            <div id="lbTop">
                <button class="lb-btn" id="lbPrev" onclick="lbStep(-1)">◀</button>
                <div id="lbTitle"></div>
                <button class="lb-btn" id="lbNext" onclick="lbStep(1)">▶</button>
                <button class="lb-btn" onclick="closeLightbox()">✕ 關閉</button>
            </div>
            <div id="lbBottom">
                <div id="lbTools">
                    <button class="lb-btn" onclick="lbZoomBy(1/1.4)">－</button>
                    <button class="lb-btn" onclick="lbReset()">還原</button>
                    <button class="lb-btn" onclick="lbZoomBy(1.4)">＋</button>
                </div>
                <div id="lbHint">左右滑動換張・雙指縮放・雙擊放大・點空白處關閉</div>
            </div>
        </div>`);
    initLightbox();
}


// ==========================================================================
// 🔍 7. 圖片燈箱（可縮放）— 比較表與商品卡的圖片共用
//   - 放大後：滾輪 / 雙指縮放、拖曳移動、雙擊（雙點）放大或還原、＋－還原 按鈕
//   - 點圖片以外的空白處、按「✕ 關閉」或 Esc 都可關閉
//   - 從比較表開啟時，可用 ◀ ▶（或鍵盤左右鍵）切換已勾選的各款，方便對照外型
// ==========================================================================
const LB_MIN = 1, LB_MAX = 8;
let lbList = [], lbIndex = 0;
let lbScale = 1, lbX = 0, lbY = 0;        // 縮放倍率與平移（像素，以圖片中心為原點）
const lbPtrs = new Map();                  // 目前按住的觸點
let lbPinch = null, lbDrag = null, lbMoved = false, lbLastTap = 0;

// 比較表圖片載入失敗：改顯示「無圖片」方框
function cmpImgFail(img) {
    const box = document.createElement("div");
    box.className = "cmp-noimg"; box.textContent = "無圖片";
    img.replaceWith(box);
    const hint = box.nextElementSibling;
    if (hint && hint.classList.contains("cmp-zoomhint")) hint.remove();
}

// 從比較表開啟：清單＝目前勾選的各款
function openCompareLightbox(key) {
    const list = compareSelected.map(k => ({ key: k, g: compareRegistry[k] })).filter(x => x.g && x.g.img)
        .map(x => ({ key: x.key, src: x.g.img, title: compareTitle(x.g).replace(/\n/g, "　") }));
    const idx = Math.max(0, list.findIndex(x => x.key === key));
    openLightbox(list, idx);
}
function openLightbox(list, index) {
    if (!list || !list.length) return;
    lbList = list; lbIndex = index || 0;
    document.getElementById("lbBox").style.display = "block";
    lbShow();
}
function closeLightbox() {
    const box = document.getElementById("lbBox");
    if (box) box.style.display = "none";
    lbPtrs.clear(); lbPinch = lbDrag = null;
}
function lbShow() {
    const it = lbList[lbIndex], img = document.getElementById("lbImg");
    document.getElementById("lbFail").style.display = "none";
    img.style.display = "block";
    img.onerror = () => { img.style.display = "none"; document.getElementById("lbFail").style.display = "block"; };
    img.src = it.src;
    document.getElementById("lbTitle").textContent = it.title || "";
    const multi = lbList.length > 1;
    document.getElementById("lbPrev").style.visibility = multi ? "visible" : "hidden";
    document.getElementById("lbNext").style.visibility = multi ? "visible" : "hidden";
    document.getElementById("lbSideL").style.display = multi ? "flex" : "none";
    document.getElementById("lbSideR").style.display = multi ? "flex" : "none";
    lbReset();
}
function lbStep(d) {
    if (lbList.length < 2) return;
    lbIndex = (lbIndex + d + lbList.length) % lbList.length;
    lbShow();
}
function lbApply() {
    document.getElementById("lbImg").style.transform = `translate(${lbX}px, ${lbY}px) scale(${lbScale})`;
}
function lbReset() { lbScale = 1; lbX = 0; lbY = 0; lbApply(); }
// 以畫面上某一點（相對於畫面中心）為中心縮放，圖片會停在手指/滑鼠下方
function lbZoomAt(factor, px, py) {
    const ns = Math.min(LB_MAX, Math.max(LB_MIN, lbScale * factor));
    const k = ns / lbScale;
    lbX = px - (px - lbX) * k; lbY = py - (py - lbY) * k;
    lbScale = ns;
    if (lbScale === 1) { lbX = 0; lbY = 0; }
    lbApply();
}
function lbZoomBy(factor) { lbZoomAt(factor, 0, 0); }
function lbCenterRel(x, y) {   // 滑鼠/觸點座標 → 相對於畫面中心
    return [x - window.innerWidth / 2, y - window.innerHeight / 2];
}

function initLightbox() {
    const box = document.getElementById("lbBox"), img = document.getElementById("lbImg");

    // 滾輪縮放
    box.addEventListener("wheel", e => {
        e.preventDefault();
        const [px, py] = lbCenterRel(e.clientX, e.clientY);
        lbZoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, px, py);
    }, { passive: false });

    // 指標事件：單指拖曳、雙指縮放（滑鼠也走同一套）
    box.addEventListener("pointerdown", e => {
        if (e.target.closest(".lb-btn")) return;
        lbMoved = false;
        lbPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (lbPtrs.size === 2) {
            const [a, b] = [...lbPtrs.values()];
            lbPinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
            lbDrag = null;
        } else if (lbPtrs.size === 1) {
            lbDrag = { x: e.clientX, y: e.clientY, ox: lbX, oy: lbY };
        }
        if (e.target === img) img.classList.add("grabbing");
    });
    box.addEventListener("pointermove", e => {
        if (!lbPtrs.has(e.pointerId)) return;
        lbPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (lbPtrs.size >= 2 && lbPinch) {
            const [a, b] = [...lbPtrs.values()];
            const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
            const [px, py] = lbCenterRel((a.x + b.x) / 2, (a.y + b.y) / 2);
            lbZoomAt(dist / lbPinch.dist, px, py);
            lbPinch.dist = dist; lbMoved = true;
        } else if (lbDrag && lbScale > 1) {
            const dx = e.clientX - lbDrag.x, dy = e.clientY - lbDrag.y;
            if (Math.abs(dx) + Math.abs(dy) > 4) lbMoved = true;
            lbX = lbDrag.ox + dx; lbY = lbDrag.oy + dy; lbApply();
        } else if (lbDrag && Math.abs(e.clientX - lbDrag.x) + Math.abs(e.clientY - lbDrag.y) > 4) {
            lbMoved = true;    // 1 倍時拖曳不平移，但也不算「點擊」
        }
    });
    const end = e => {
        // 1 倍時單指左右滑動＝換上一張 / 下一張
        if (lbDrag && lbPtrs.size === 1 && lbScale <= 1.05 && !lbPinch && e.type === "pointerup") {
            const dx = e.clientX - lbDrag.x, dy = e.clientY - lbDrag.y;
            if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) lbStep(dx < 0 ? 1 : -1);
        }
        lbPtrs.delete(e.pointerId);
        img.classList.remove("grabbing");
        if (lbPtrs.size < 2) lbPinch = null;
        if (lbPtrs.size === 1) { const [p] = [...lbPtrs.values()]; lbDrag = { x: p.x, y: p.y, ox: lbX, oy: lbY }; }
        if (lbPtrs.size === 0) lbDrag = null;
    };
    box.addEventListener("pointerup", end);
    box.addEventListener("pointercancel", end);

    // 點擊：點到圖片＝（雙擊）放大/還原；點到空白處＝關閉
    box.addEventListener("click", e => {
        if (e.target.closest(".lb-btn")) return;
        if (lbMoved) { lbMoved = false; return; }          // 剛拖曳或縮放完，不算點擊
        if (e.target === img) {
            const now = Date.now();
            if (now - lbLastTap < 320) {                   // 雙擊／雙點
                const [px, py] = lbCenterRel(e.clientX, e.clientY);
                if (lbScale > 1.05) lbReset(); else lbZoomAt(2.5, px, py);
                lbLastTap = 0;
            } else lbLastTap = now;
            return;
        }
        closeLightbox();
    });

    // 鍵盤：Esc 關閉、左右切換、＋－縮放
    document.addEventListener("keydown", e => {
        if (box.style.display !== "block") return;
        if (e.key === "Escape") { closeLightbox(); e.stopPropagation(); }
        else if (e.key === "ArrowLeft") lbStep(-1);
        else if (e.key === "ArrowRight") lbStep(1);
        else if (e.key === "+" || e.key === "=") lbZoomBy(1.4);
        else if (e.key === "-") lbZoomBy(1 / 1.4);
    }, true);
}


// ==========================================================================
// 🛒 購買清單：客人一次買多樣商品 / 服務時，勾選後集中顯示所有條碼，
//    可「依序掃描」一張張顯示，不用在頁面間跳來跳去
// ==========================================================================
const buyRegistry = {};   // key → 資料
let buySelected = [];     // 勾選順序
let buyOff = {};          // 「key|條碼序號」→ true 代表這張條碼不掃（例如免運/收費二選一）
let seqList = [], seqIdx = 0;
const cartOpen = {};   // 購買清單裡哪幾項是展開的（重畫時保持）

function buyKey(g) { return ("B_" + (g.cat || "") + (g.brand || "") + "_" + compareKey(g)).replace(/[^\w一-龥-]/g, "_"); }
function buildBuyBox(g) {
    if (!Array.isArray(g.barcode) || !g.barcode.some(Boolean)) return "";
    const key = buyKey(g);
    buyRegistry[key] = g;
    return `<label class="buy-box"><input type="checkbox" data-buykey="${key}" onchange="toggleBuy(this)"> 🛒 購買</label>`;
}
function syncBuyBoxes() {
    document.querySelectorAll("input[data-buykey]").forEach(el => { el.checked = buySelected.includes(el.dataset.buykey); });
}
function toggleBuy(el) {
    const key = el.dataset.buykey;
    if (el.checked) {
        if (!buySelected.includes(key)) {
            buySelected.push(key);
            // 運費條碼（免運 / 收費）預設不勾，避免兩個都掃到；要用哪個再自己點
            const g = buyRegistry[key];
            g.barcode.forEach((c, i) => { if (/運|收費/.test(getBarcodeLabel(g, i))) buyOff[key + "|" + i] = true; });
        }
    } else {
        buySelected = buySelected.filter(k => k !== key);
    }
    syncBuyBoxes();
    updateCartBtn();
}
function updateCartBtn() {
    const btn = document.getElementById("cartBtn");
    if (!btn) return;
    document.getElementById("cartCount").innerText = buySelected.length;
    btn.style.display = buySelected.length ? "flex" : "none";
    const cmpShown = document.getElementById("cmpBar") && document.getElementById("cmpBar").style.display === "flex";
    btn.style.bottom = cmpShown ? "80px" : "18px";
}
function buyTitle(g) { return `[${g.brand}-${g.cat}] ${foldTitle(g)}`; }
function openCart() { renderCart(); document.getElementById("cartModal").style.display = "flex"; }
function removeBuy(key) { buySelected = buySelected.filter(k => k !== key); syncBuyBoxes(); updateCartBtn(); buySelected.length ? renderCart() : closeModal("cartModal"); }
function clearBuy() { buySelected = []; buyOff = {}; syncBuyBoxes(); updateCartBtn(); closeModal("cartModal"); }
function toggleBuyCode(id) { buyOff[id] = !buyOff[id]; renderCart(); }
function renderCart() {
    let html = "";
    buySelected.forEach((key, n) => {
        const g = buyRegistry[key]; if (!g) return;
        let chips = "";
        g.barcode.forEach((code, i) => {
            if (!code) return;
            const id = key + "|" + i, on = !buyOff[id];
            chips += `<span class="cart-code ${on ? "on" : ""}">
                <label><input type="checkbox" ${on ? "checked" : ""} onchange="toggleBuyCode('${id}')"> ${getBarcodeLabel(g, i)}</label>
                <button onclick="zoomBarcode('${code}')">條碼</button></span>`;
        });
        // 標題列（淡藍色）點一下展開：看活動 / 註冊說明，並可按活動、退稅等 QR 給客人掃
        html += `<div class="cart-item fold-card">
            <details ${cartOpen[key] ? "open" : ""} ontoggle="cartOpen['${key}'] = this.open">
                <summary class="fold-head">
                    ${g.img ? `<img src="${g.img}" class="fold-thumb" onerror="this.style.display='none'">` : ""}
                    <span class="fold-title">
                        <span class="fold-tag">${n + 1}. [${g.brand}-${g.cat}]</span>
                        ${escHtml(foldTitle(g))}
                    </span>
                    <button class="cmp-remove" onclick="event.preventDefault(); removeBuy('${key}')">移除</button>
                    <span class="fold-arrow">▼</span>
                </summary>
                <div class="cart-detail">
                    <div class="cart-name">${highlightPrice(g.name)}</div>
                    ${g.desc ? `<div class="cart-desc">${highlightPrice(g.desc)}</div>` : ""}
                    ${buildSpecsHtml(g.specs)}
                    <div class="action-btns">${buildLinkButtons(g)}</div>
                </div>
            </details>
            <div class="cart-codes">${buyFee(g) ? `<span class="cart-fee">🚚 運費 ${escHtml(buyFee(g))}</span>` : ""}${chips}</div>
            ${buildWarrantyBox(g, true)}
        </div>`;
    });
    const total = buildSeqList().length;
    document.getElementById("cartBody").innerHTML = html;
    document.getElementById("cartSeqBtn").innerText = `▶ 依序掃描（${total} 張條碼）`;
    document.getElementById("cartSeqBtn").disabled = total === 0;
    syncWarrantyBoxes();
}
function buildSeqList() {
    const list = [];
    buySelected.forEach(key => {
        const g = buyRegistry[key]; if (!g) return;
        g.barcode.forEach((code, i) => {
            if (code && !buyOff[key + "|" + i]) list.push({ code, label: getBarcodeLabel(g, i), title: buyTitle(g), fee: buyFee(g) });
        });
        pickedWarranties(g).forEach(({ slot, w }) => {
            if (!buyOff[slot + "|w"]) list.push({ code: w.code, label: `🛡️ 延長保固${w.type} $${w.fee}`, title: buyTitle(g), fee: buyFee(g) });
        });
    });
    return list;
}
// 取出商品的「運費資訊」（去掉 HTML），掃條碼時提醒這台運費多少
function buyFee(g) {
    const s = (g.specs || []).find(x => x.label === "運費資訊");
    return s ? String(s.value).replace(/<[^>]*>/g, "").trim() : "";
}
function startSeq() {
    seqList = buildSeqList(); seqIdx = 0;
    if (!seqList.length) return;
    document.getElementById("seqModal").style.display = "flex";
    showSeq();
}
function seqStep(d) {
    const n = seqIdx + d;
    if (n < 0) return;
    if (n >= seqList.length) { closeModal("seqModal"); return; }   // 最後一張按「下一張」= 完成
    seqIdx = n; showSeq();
}
function showSeq() {
    const it = seqList[seqIdx];
    document.getElementById("seqCounter").innerText = `${seqIdx + 1} / ${seqList.length}`;
    document.getElementById("seqTitle").innerText = it.title;
    document.getElementById("seqLabel").innerText = it.label;
    const fee = document.getElementById("seqFee");
    fee.innerText = it.fee ? `🚚 這台運費：${it.fee}` : "";
    fee.style.display = it.fee ? "block" : "none";
    document.getElementById("seqNum").innerText = it.code;
    const opts = { width: 3, height: 100, displayValue: true, fontSize: 24, textMargin: 0, margin: 0 };
    try { JsBarcode("#seqCanvas", it.code, { ...opts, format: "EAN13" }); }
    catch (e) { JsBarcode("#seqCanvas", it.code, { ...opts, format: "CODE128" }); }
    document.getElementById("seqPrev").disabled = seqIdx === 0;
    document.getElementById("seqNext").innerText = seqIdx === seqList.length - 1 ? "✅ 完成" : "下一張 ▶";
}
function initCartUI() {
    const css = document.createElement("style");
    css.textContent = `
        #barcodeModal, #qrCodeOverlay { z-index:2100; }
        #cartBtn { display:none; position:fixed; right:14px; bottom:18px; z-index:950; align-items:center; gap:6px; padding:12px 16px; border:none; border-radius:30px; background:#ff8a00; color:#fff; font-weight:bold; font-size:1rem; box-shadow:0 4px 14px rgba(0,0,0,.25); cursor:pointer; }
        .cart-fee { display:inline-flex; align-items:center; padding:4px 8px; background:#ffebe9; color:#d70015; border-radius:8px; font-weight:bold; font-size:.85rem; }
        #cartCount { background:#fff; color:#ff8a00; border-radius:12px; padding:0 8px; }
        .cart-panel { background:#fff; width:96%; max-width:600px; max-height:92vh; border-radius:16px; display:flex; flex-direction:column; overflow:hidden; }
        #cartBody { overflow:auto; padding:10px 12px; }
        .cart-item { margin-bottom:10px; }
        .cart-item details[open] .fold-arrow { transform:rotate(180deg); }
        .cart-item details[open] > .fold-head { background:#d6e6ff; }
        .cart-detail { padding:10px 12px; border-top:1px solid #e3ecfb; font-size:.9rem; line-height:1.5; }
        .cart-detail .action-btns:empty { display:none; }
        .cart-desc { margin-top:6px; color:#333; }
        .cart-codes { padding:8px 10px 10px; margin-top:0 !important; }
        .cart-item-head { display:flex; align-items:center; gap:8px; }
        .cart-item-head img { width:40px; height:40px; object-fit:contain; border:1px solid #eee; border-radius:6px; flex-shrink:0; }
        .cart-item-head b { flex:1; font-size:.9rem; line-height:1.35; }
        .cart-codes { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
        .cart-code { display:flex; align-items:center; gap:6px; padding:4px 6px 4px 8px; border:1px solid #ddd; border-radius:8px; background:#f5f5f5; color:#999; font-size:.82rem; }
        .cart-code.on { background:#eef4ff; border-color:#b3d7ff; color:#1d1d1f; }
        .cart-code input { width:16px; height:16px; margin:0; }
        .cart-code button { padding:4px 8px; border:none; border-radius:6px; background:#374151; color:#fff; font-weight:bold; font-size:.75rem; cursor:pointer; }
        .cart-foot { display:flex; gap:8px; padding:10px 12px; border-top:1px solid #eee; }
        .cart-foot button { flex:1; padding:12px; border:none; border-radius:10px; font-weight:bold; cursor:pointer; }
        #cartSeqBtn { background:#007AFF; color:#fff; flex:2; }
        #cartSeqBtn:disabled { background:#b8c4d6; }
        #seqModal { z-index:2000; }
        .seq-panel { background:#fff; width:92%; max-width:420px; padding:18px; border-radius:16px; text-align:center; }
        #seqCanvas { max-width:100%; height:auto; }
        .seq-nav { display:flex; gap:8px; margin-top:12px; }
        .seq-nav button { flex:1; padding:14px; border:none; border-radius:10px; font-weight:bold; font-size:1rem; cursor:pointer; }
    `;
    document.head.appendChild(css);
    document.body.insertAdjacentHTML("beforeend", `
        <button id="cartBtn" onclick="openCart()">🛒 購買清單 <span id="cartCount">0</span></button>
        <div id="cartModal" class="modal" onclick="if(event.target===this) closeModal('cartModal')">
            <div class="cart-panel">
                <div class="cmp-head">
                    <b>🛒 購買清單</b>
                    <span style="font-size:.78rem; color:#888;">勾掉的條碼不會出現在依序掃描；運費條碼預設不勾</span>
                </div>
                <div id="cartBody"></div>
                <div class="cart-foot">
                    <button style="background:#ffebe9; color:#ff3b30;" onclick="if(confirm('確定清空購買清單？')) clearBuy()">清空</button>
                    <button style="background:#333; color:#fff;" onclick="closeModal('cartModal')">關閉</button>
                    <button id="cartSeqBtn" onclick="startSeq()">▶ 依序掃描</button>
                </div>
            </div>
        </div>
        <div id="seqModal" class="modal">
            <div class="seq-panel">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <b id="seqCounter" style="color:#007AFF;"></b>
                    <button onclick="closeModal('seqModal')" style="border:none; background:none; font-size:1.6rem; color:#888; cursor:pointer;">×</button>
                </div>
                <div id="seqTitle" style="font-weight:bold; font-size:.95rem; line-height:1.4;"></div>
                <div id="seqFee" style="display:none; margin-top:6px; padding:4px 10px; background:#ffebe9; color:#d70015; border-radius:8px; font-weight:bold; font-size:1.05rem;"></div>
                <div id="seqLabel" style="margin:8px 0; font-weight:bold; color:#b35c00; font-size:1.05rem;"></div>
                <svg id="seqCanvas"></svg>
                <p id="seqNum" style="margin:6px 0 0;"></p>
                <div class="seq-nav">
                    <button id="seqPrev" style="background:#eee; color:#333;" onclick="seqStep(-1)">◀ 上一張</button>
                    <button id="seqNext" style="background:#007AFF; color:#fff;" onclick="seqStep(1)">下一張 ▶</button>
                </div>
            </div>
        </div>`);
}


// ==========================================================================
// 🛡️ 延長保固：冰箱 / 洗衣機商品卡、尾牙 DM 活動卡下拉選售價級距 → 出現保固條碼按鈕與費用
//    級距與條碼直接讀第一頁「常用條碼」裡的保固資料（改那邊這裡就跟著變）
// ==========================================================================
const WARRANTY_BRAND = { "冰箱": "冰箱保固(1+2)非", "冷凍櫃": "冰箱保固(1+2)非", "洗衣機": "洗/烘衣機保固(1+2)非" };
// 尾牙等 DM 活動卡：依活動分類（brand 欄）決定保固；電視有 2+2、3+2 兩種，各一個下拉
const WARRANTY_DM = { "電視": ["電視保固(2+2)", "電視保固(3+2)"], "電冰箱": ["冰箱保固(1+2)非"], "冰箱": ["冰箱保固(1+2)非"], "洗衣機": ["洗/烘衣機保固(1+2)非"] };
const wtyPick = {};   // 「buyKey~第幾種保固」→ 選到的級距序號
let wtyCache = {};
function warrantyBrands(g) {
    if (!g) return [];
    if (WARRANTY_BRAND[g.cat]) return [WARRANTY_BRAND[g.cat]];
    if (/^DM/.test(g.cat || "") && WARRANTY_DM[g.brand]) return WARRANTY_DM[g.brand];
    return [];
}
function warrantyPlans(brand) {
    if (!brand || typeof rawData === "undefined") return [];
    if (wtyCache[brand]) return wtyCache[brand];
    const list = [];
    const type = (brand.match(/\(.*$/) || [""])[0];
    rawData.filter(d => d.cat === "常用條碼" && d.brand === brand && /費用\$\d+/.test(d.desc || "")).forEach(d => {
        const fee = (d.desc.match(/費用\$(\d+)/) || [])[1];
        const lines = plainText(d.name).split("\n").map(x => x.trim());
        const tierLine = lines.find(x => /\d/.test(x) && (x.includes("-") || x.includes("以上"))) || "";
        const tier = tierLine.replace(/,/g, "").replace(/\$?(\d+)\s*-\s*\$?(\d+)/, "$$$1~$$$2").replace(/^\$?(\d+)以上/, "$$$1以上");
        if (fee && d.barcode && d.barcode[0]) list.push({ tier, fee, code: d.barcode[0], type });
    });
    return (wtyCache[brand] = list);
}
// 這筆資料已選的保固（可能不只一種）：[{slot, w}]
function pickedWarranties(g) {
    const key = buyKey(g), out = [];
    warrantyBrands(g).forEach((brand, bi) => {
        const slot = key + "~" + bi, i = wtyPick[slot];
        const w = i === undefined ? null : warrantyPlans(brand)[i];
        if (w) out.push({ slot, w });
    });
    return out;
}
function buildWarrantyBox(g, inCart) {
    const key = buyKey(g);
    let html = "";
    warrantyBrands(g).forEach((brand, bi) => {
        const plans = warrantyPlans(brand);
        if (!plans.length) return;
        buyRegistry[key] = g;
        const slot = key + "~" + bi;
        const opts = plans.map((p, i) => `<option value="${i}">售價${p.tier}｜保固$${p.fee}</option>`).join("");
        html += `<div class="wty-box${inCart ? " in-cart" : ""}">
            <select data-wtykey="${slot}" onchange="pickWarranty('${slot}', this.value)">
                <option value="">🛡️ 延長保固${plans[0].type}：依售價選級距</option>${opts}
            </select>
            <span class="wty-out" data-wtyout="${slot}"></span>
        </div>`;
    });
    return html;
}
function slotPlan(slot) {
    const [key, bi] = slot.split("~"), g = buyRegistry[key];
    const brand = g && warrantyBrands(g)[bi], i = wtyPick[slot];
    return brand && i !== undefined ? warrantyPlans(brand)[i] || null : null;
}
function pickWarranty(slot, v) {
    if (v === "") delete wtyPick[slot]; else wtyPick[slot] = Number(v);
    delete buyOff[slot + "|w"];
    syncWarrantyBoxes();
    if (document.getElementById("cartModal") && document.getElementById("cartModal").style.display === "flex") renderCart();
}
function syncWarrantyBoxes() {
    document.querySelectorAll("select[data-wtykey]").forEach(el => {
        const k = el.dataset.wtykey;
        el.value = wtyPick[k] === undefined ? "" : String(wtyPick[k]);
    });
    document.querySelectorAll("[data-wtyout]").forEach(el => {
        const k = el.dataset.wtyout, w = slotPlan(k);
        const inCart = el.closest(".wty-box.in-cart"), on = !buyOff[k + "|w"];
        const chk = inCart && w ? `<label class="wty-chk"><input type="checkbox" ${on ? "checked" : ""} onchange="toggleBuyCode('${k}|w')"> ${on ? "要加保固" : "不加保固（不會掃）"}</label>` : "";
        el.innerHTML = w ? `${chk}<span class="wty-fee" style="${on || !inCart ? "" : "text-decoration:line-through; color:#999;"}">保固${w.type}費用 $${w.fee}</span>
            <button class="action-btn wty-btn" onclick="zoomBarcode('${w.code}')">🛡️ 保固$${w.fee}</button>` : "";
        if (inCart) el.closest(".wty-box").classList.toggle("off", !!w && !on);
    });
}
(function () {
    const css = document.createElement("style");
    css.textContent = `
        .wty-box { margin:10px 0 4px; padding:8px 10px; border:1px dashed #7aa7e8; border-radius:10px; background:#f3f8ff; }
        .wty-box select { width:100%; padding:8px; border:1px solid #b3d7ff; border-radius:8px; font-size:.95rem; font-weight:bold; background:#fff; }
        .wty-out { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:0; }
        .wty-out:not(:empty) { margin-top:8px; }
        .wty-fee { color:#d70015; font-weight:bold; }
        .wty-btn { background:#0f766e !important; color:#fff !important; font-weight:bold; border:none; border-radius:8px; padding:8px 12px; cursor:pointer; }
        .wty-box.in-cart { margin:0 10px 10px; }
        .wty-box.off { background:#f5f5f5; border-color:#ccc; }
        .wty-chk { display:flex; align-items:center; gap:6px; width:100%; font-weight:bold; color:#0f766e; font-size:1rem; }
        .wty-box.off .wty-chk { color:#999; }
        .wty-chk input { width:20px; height:20px; margin:0; }
    `;
    document.head.appendChild(css);
})();
