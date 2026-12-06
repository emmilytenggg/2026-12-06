"use strict"; // 啟用嚴格模式避免意外的全域變數
const path = require("node:path"); // 載入 Node.js 路徑處理工具
const http = require("node:http"); // 載入 Node.js HTTP 伺服器工具
const express = require("express"); // 載入 Express 網頁伺服器
const { Server } = require("socket.io"); // 載入 Socket.IO 即時通訊伺服器
const PROJECT_DIR = __dirname; // 設定專案根目錄
const PUBLIC_DIR = path.join(PROJECT_DIR, "public"); // 設定 public 靜態網頁目錄
const DEFAULT_PORT = 3000; // 設定預設 HTTP 連線埠號
const MAX_PORT = 65535; // 設定 TCP 連線埠號上限
const MAX_COORDINATE = 100; // 限制玩家座標的絕對值範圍
const MAX_NICKNAME_LENGTH = 12; // 設定玩家暱稱最多十二個字
const MAX_CHARACTER_ID = 7; // 設定可接受的角色編號上限
const QUESTION_COUNT = 6; // 設定單局總題數為六題
const POSITION_BROADCAST_MS = 100; // 設定每十分之一秒廣播玩家位置
const allowOriginSetting = typeof process.env.ALLOW_ORIGIN === "string" ? process.env.ALLOW_ORIGIN.trim() : ""; // 讀取跨網域設定原文以辨識錯誤設定
const allowedOrigins = parseAllowedOrigins(allowOriginSetting); // 解析一個或多個允許跨網域連線的網址
const teacherKey = typeof process.env.TEACHER_KEY === "string" ? process.env.TEACHER_KEY : ""; // 讀取老師重置伺服器密碼
const app = express(); // 建立 Express 應用程式
const httpServer = http.createServer(app); // 建立 HTTP 伺服器供網頁與 Socket.IO 共用
const corsOptions = { origin: function (origin, callback) { callback(null, isOriginAllowed(origin)); }, methods: ["GET", "POST"] }; // 設定 Socket.IO 跨網域來源規則
const io = new Server(httpServer, { cors: corsOptions, allowRequest: function (request, callback) { callback(null, isOriginAllowed(request.headers.origin)); } }); // 建立含跨網域檢查的 Socket.IO 伺服器
const players = new Map(); // 在記憶體保存目前連線玩家
const leaderboard = new Map(); // 在記憶體保存本局排行榜紀錄
let roundStartedAt = Date.now(); // 記錄本局由伺服器啟動的時間
let nextCompletionOrder = 1; // 記錄下一個答完六題的名次
function parseAllowedOrigins(value) { // 將 ALLOW_ORIGIN 轉成標準來源清單
	return value.split(",").map(function (origin) { // 支援以逗號分隔多個 GitHub Pages 來源
		const trimmed = origin.trim(); // 移除網址前後空白
		if (trimmed === "*") return "*"; // 保留明確設定的全來源通配值
		try { return new URL(trimmed).origin; } catch (error) { return ""; } // 只接受可解析的 HTTP 或 HTTPS 網址
	}).filter(Boolean); // 移除空白或無效來源
} // 結束跨網域來源解析
function isOriginAllowed(origin) { // 判斷 Socket.IO 請求來源是否獲准
	if (!origin || !allowOriginSetting || allowedOrigins.includes("*")) return true; // 沒有指定跨網域清單時允許開發連線
	return allowedOrigins.includes(origin); // 只接受清單中明確允許的來源
} // 結束跨網域來源檢查
function isPlainObject(value) { // 確認收到的事件資料為一般物件
	return value !== null && typeof value === "object" && !Array.isArray(value); // 排除 null、陣列和基本型別
} // 結束一般物件檢查
function isIntegerInRange(value, minimum, maximum) { // 確認數值為指定範圍內的整數
	return Number.isInteger(value) && value >= minimum && value <= maximum; // 拒絕非整數與超界數值
} // 結束整數範圍檢查
function sanitizeNickname(value) { // 清理並限制玩家暱稱長度
	if (typeof value !== "string") return null; // 只接受文字暱稱
	const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").trim(); // 移除控制字元並去除前後空白
	const nickname = Array.from(cleaned).slice(0, MAX_NICKNAME_LENGTH).join(""); // 依 Unicode 字元數限制最多十二字
	return nickname.length > 0 ? nickname : null; // 拒絕空白暱稱
} // 結束暱稱清理
function sendSocketError(socket, eventName, message) { // 以私訊回報單一玩家的驗證錯誤
	socket.emit("serverError", { event: eventName, message: message }); // 使用非保留名稱送出伺服器錯誤事件
} // 結束錯誤訊息回報
function serializePlayer(player) { // 建立可安全廣播的玩家位置資料
	return { id: player.id, nickname: player.nickname, name: player.nickname, characterId: player.characterId, look: player.characterId, x: player.x, z: player.z, facing: player.facing, r: player.facing, correctAnswers: player.correctAnswers, firstTryCorrectAnswers: player.firstTryCorrectAnswers }; // 回傳相容遊戲前端的公開欄位
} // 結束玩家資料序列化
function broadcastPlayers() { // 廣播目前所有在線玩家的位置
	io.emit("players", Array.from(players.values()).map(serializePlayer)); // 對所有房間玩家送出最新位置清單
} // 結束位置廣播
function buildRank() { // 建立依完賽順序與答題進度排列的排行榜
	return Array.from(leaderboard.values()).sort(function (left, right) { // 複製記憶體紀錄後排序
		if (left.completion && right.completion) return left.completion.order - right.completion.order; // 已完成者依伺服器完成順序排列
		if (left.completion) return -1; // 已完成者排在尚未完成者前面
		if (right.completion) return 1; // 尚未完成者排在已完成者後面
		return right.correctAnswers - left.correctAnswers || right.firstTryCorrectAnswers - left.firstTryCorrectAnswers || left.joinedAt - right.joinedAt; // 其餘玩家依答對數、首答數和加入時間排序
	}).map(function (player, index) { // 加入名次並挑選公開排行榜欄位
		return { rank: index + 1, id: player.id, nickname: player.nickname, characterId: player.characterId, correctAnswers: player.correctAnswers, firstTryCorrectAnswers: player.firstTryCorrectAnswers, finished: Boolean(player.completion), completionOrder: player.completion ? player.completion.order : null, elapsedMs: player.completion ? player.completion.elapsedMs : null, completedAt: player.completion ? player.completion.completedAt : null, connected: player.connected }; // 回傳不含私密伺服器狀態的排行資料
	}); // 結束排行榜資料整理
} // 結束排行榜建立
function broadcastRank() { // 將最新排行榜送給所有連線玩家
	io.emit("rank", buildRank()); // 廣播記憶體中的即時排行榜
} // 結束排行榜廣播
function broadcastResetState() { // 廣播新局開始時的玩家與排行榜狀態
	broadcastPlayers(); // 送出重置後的玩家位置清單
	broadcastRank(); // 送出清空後的新局排行榜
	io.emit("roundStarted", { startedAt: roundStartedAt, questionCount: QUESTION_COUNT }); // 通知所有玩家新局伺服器開始時間
} // 結束新局狀態廣播
app.get("/health", function (request, response) { response.json({ status: "ok", players: players.size, questionCount: QUESTION_COUNT }); }); // 提供伺服器健康狀態檢查
app.use(express.static(PUBLIC_DIR)); // 優先提供 public 資料夾中的網頁與靜態資源
app.get("/", function (request, response, next) { response.sendFile(path.join(PROJECT_DIR, "index.html"), function (error) { if (error) next(error); }); }); // public 沒有首頁時回退至目前根目錄遊戲首頁
app.get(["/style.css", "/scene.js", "/sketch.js", "/mp.js"], function (request, response, next) { response.sendFile(path.join(PROJECT_DIR, request.path.slice(1)), function (error) { if (error) next(error); }); }); // 相容提供根目錄中的浮島前端檔案
app.use("/libraries", express.static(path.join(PROJECT_DIR, "libraries"))); // 提供根目錄遊戲使用的本機函式庫
app.use(function (request, response) { response.status(404).json({ error: "找不到要求的網頁或資源" }); }); // 以 JSON 回覆不存在的路由
io.on("connection", function (socket) { // 處理新的 Socket.IO 玩家連線
	socket.emit("connected", { socketId: socket.id, questionCount: QUESTION_COUNT }); // 傳送連線成功與題目總數
	socket.on("join", function (payload) { // 接收玩家加入事件
		if (!isPlainObject(payload)) return sendSocketError(socket, "join", "加入資料必須是物件。"); // 驗證加入資料格式
		if (socket.data.playerId) return sendSocketError(socket, "join", "此連線已加入遊戲。"); // 避免同一連線重複建立玩家
		const nickname = sanitizeNickname(payload.nickname === undefined ? payload.name : payload.nickname); // 清理暱稱並限制最多十二字
		const characterId = payload.characterId === undefined ? payload.characterIndex === undefined ? payload.look : payload.characterIndex : payload.characterId; // 讀取角色編號及相容欄位
		if (!nickname) return sendSocketError(socket, "join", "暱稱須為一至十二個字。"); // 拒絕空白或無效暱稱
		if (!isIntegerInRange(characterId, 0, MAX_CHARACTER_ID)) return sendSocketError(socket, "join", "角色編號必須是零至七的整數。"); // 驗證角色編號範圍
		const now = Date.now(); // 使用伺服器時間記錄玩家加入時刻
		const player = { id: socket.id, nickname: nickname, characterId: characterId, x: 0, z: 0, facing: 0, correctAnswers: 0, firstTryCorrectAnswers: 0, joinedAt: now, connected: true, completion: null }; // 建立不依賴資料庫的記憶體玩家資料
		players.set(socket.id, player); // 將在線玩家加入記憶體清單
		leaderboard.set(socket.id, player); // 將玩家加入記憶體排行榜
		socket.data.playerId = socket.id; // 將玩家識別碼綁定目前 Socket.IO 連線
		socket.join("main"); // 將玩家加入預設多人遊戲房間
		socket.emit("welcome", { id: socket.id, name: nickname, nickname: nickname, characterId: characterId, look: characterId, room: "main", roundStartedAt: roundStartedAt }); // 回傳玩家建立資料與本局開始時間
		broadcastPlayers(); // 立即廣播加入後的完整位置清單
		broadcastRank(); // 玩家加入後即時更新排行榜
	}); // 結束玩家加入事件
	socket.on("move", function (payload) { // 接收玩家位置與面向更新事件
		const player = players.get(socket.data.playerId); // 取得目前連線所屬玩家
		if (!player) return sendSocketError(socket, "move", "請先送出 join 加入遊戲。"); // 阻止未加入玩家更新座標
		if (!isPlainObject(payload)) return sendSocketError(socket, "move", "移動資料必須是物件。"); // 驗證移動資料格式
		const facing = payload.facing === undefined ? payload.r : payload.facing; // 讀取面向角度並相容 r 欄位
		if (typeof payload.x !== "number" || !Number.isFinite(payload.x) || Math.abs(payload.x) > MAX_COORDINATE) return sendSocketError(socket, "move", "x 座標必須介於 -100 到 100。"); // 驗證水平座標範圍
		if (typeof payload.z !== "number" || !Number.isFinite(payload.z) || Math.abs(payload.z) > MAX_COORDINATE) return sendSocketError(socket, "move", "z 座標必須介於 -100 到 100。"); // 驗證深度座標範圍
		if (typeof facing !== "number" || !Number.isFinite(facing) || facing < -Math.PI || facing > Math.PI) return sendSocketError(socket, "move", "面向角度必須介於 -π 到 π。"); // 驗證面向角度範圍
		player.x = payload.x; // 更新玩家水平位置
		player.z = payload.z; // 更新玩家深度位置
		player.facing = facing; // 更新玩家面向角度
	}); // 結束玩家移動事件
	socket.on("progress", function (payload, positionalFirstTryCount) { // 接收答對數與首次答對數進度事件
		const player = players.get(socket.data.playerId); // 取得目前連線所屬玩家
		if (!player) return sendSocketError(socket, "progress", "請先送出 join 加入遊戲。"); // 阻止未加入玩家更新進度
		const correctAnswers = typeof payload === "number" ? payload : isPlainObject(payload) ? payload.correctAnswers === undefined ? payload.correctCount === undefined ? payload.n : payload.correctCount : payload.correctAnswers : null; // 讀取答對總數並相容舊欄位格式
		const firstTryCount = typeof payload === "number" ? positionalFirstTryCount : isPlainObject(payload) ? payload.firstTryCorrectAnswers === undefined ? payload.firstTryCorrectCount : payload.firstTryCorrectAnswers : null; // 讀取首次答對數並相容舊欄位格式
		if (!isIntegerInRange(correctAnswers, 0, QUESTION_COUNT)) return sendSocketError(socket, "progress", "答對題數必須是零至六的整數。"); // 驗證答對題數範圍
		if (!isIntegerInRange(firstTryCount, 0, QUESTION_COUNT) || firstTryCount > correctAnswers) return sendSocketError(socket, "progress", "首次答對數必須介於零和答對題數之間。"); // 驗證首次答對數範圍
		if (correctAnswers < player.correctAnswers || firstTryCount < player.firstTryCorrectAnswers) return sendSocketError(socket, "progress", "答題進度不可倒退，請使用老師重置開新局。"); // 防止客戶端回退已送出的本局答題進度
		const changed = player.correctAnswers !== correctAnswers || player.firstTryCorrectAnswers !== firstTryCount; // 判斷排行榜進度是否有變化
		const wasCompleted = Boolean(player.completion); // 記錄更新前是否已完成六題
		player.correctAnswers = correctAnswers; // 更新目前答對題數
		player.firstTryCorrectAnswers = firstTryCount; // 更新第一次作答即答對題數
		if (correctAnswers === QUESTION_COUNT && !player.completion) { // 偵測玩家第一次答完六題
			const completedAt = Date.now(); // 使用伺服器目前時間記錄完成時刻
			player.completion = { order: nextCompletionOrder, completedAt: completedAt, elapsedMs: Math.max(0, completedAt - roundStartedAt) }; // 記錄伺服器排序與本局用時
			nextCompletionOrder += 1; // 保留下一位完成者的伺服器名次
		} // 結束玩家六題完成紀錄
		if (changed || !wasCompleted && player.completion) broadcastRank(); // 僅在進度變動或首次完賽時廣播排行榜
	}); // 結束玩家答題進度事件
	socket.on("reset", function (payload) { // 接收老師要求清空排行榜並開新局事件
		const suppliedKey = typeof payload === "string" ? payload : isPlainObject(payload) ? payload.password : null; // 讀取 reset 密碼欄位
		if (!teacherKey) return sendSocketError(socket, "reset", "伺服器尚未設定 TEACHER_KEY，無法重置。"); // 未設定老師密碼時一律拒絕重置
		if (typeof suppliedKey !== "string" || suppliedKey.length > 256 || suppliedKey !== teacherKey) return sendSocketError(socket, "reset", "老師密碼錯誤，重置未執行。"); // 檢查重置密碼型別長度與內容
		roundStartedAt = Date.now(); // 以伺服器時間記錄新局開始時刻
		nextCompletionOrder = 1; // 將完賽名次重設為第一名
		leaderboard.clear(); // 清空只存在記憶體中的上一局排行榜
		players.forEach(function (player) { player.x = 0; player.z = 0; player.facing = 0; player.correctAnswers = 0; player.firstTryCorrectAnswers = 0; player.completion = null; leaderboard.set(player.id, player); }); // 重置在線玩家位置與答題進度並重新加入排行榜
		io.emit("reset", { roundStartedAt: roundStartedAt, questionCount: QUESTION_COUNT }); // 通知所有玩家伺服器已建立新局
		broadcastResetState(); // 廣播新局玩家位置與空白排行榜
	}); // 結束老師重置事件
	socket.on("disconnect", function () { // 處理玩家離開或網路中斷
		const player = players.get(socket.data.playerId); // 取得離線玩家資料
		if (!player) return; // 略過尚未加入遊戲的連線
		player.connected = false; // 將玩家標記為目前離線
		players.delete(player.id); // 從即時位置廣播清單移除離線玩家
		broadcastPlayers(); // 立即通知其他玩家有人離線
		broadcastRank(); // 同步更新排行榜的連線狀態
	}); // 結束離線玩家處理
}); // 結束 Socket.IO 連線事件
setInterval(broadcastPlayers, POSITION_BROADCAST_MS).unref(); // 每 0.1 秒廣播所有在線玩家位置
const requestedPort = Number(process.env.PORT || DEFAULT_PORT); // 讀取 PORT 環境變數或採用預設值
const PORT = Number.isInteger(requestedPort) && requestedPort >= 1 && requestedPort <= MAX_PORT ? requestedPort : DEFAULT_PORT; // 驗證連線埠範圍並設定有效值
httpServer.listen(PORT, "0.0.0.0", function () { console.log("多人遊戲伺服器已啟動：http://localhost:" + PORT); }); // 啟動可供區域網路連線的多人遊戲伺服器