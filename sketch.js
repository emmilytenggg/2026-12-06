const SERVER_URL = 'https://cfchen58.synology.me:3443'; // 老師全班共用多人伺服器網址
const islandSketch = function (p) { // 建立 p5.js 實例模式的浮島場景控制器
	let islandScene = null; // 保存 Three.js 場景控制介面
	let lastProgressSent = 0; // 記錄上次回報答題進度的題數避免重複送出
	MP.on('status', function (state, message) { // 監聽多人連線狀態並顯示在控制台
		console.log('[多人連線]', state, message || ''); // 在開發者工具顯示連線過程
	}); // 結束連線狀態監聽
	MP.on('players', function (list) { // 收到同房間玩家名冊與位置時同步到場景
		if (islandScene) islandScene.syncRemotePlayers(list); // 將其他旅人同步到 3D 場景
	}); // 結束玩家名冊同步
	let viewSize = 1; // 保存目前的滾輪縮放比例
	let pendingStampId = null; // 保存目前按下的 p5 膠囊標籤編號
	let lastShownStampId = null; // 記錄已顯示說明的最近集章編號
	let overlayCanvas = null; // 保存 p5 畫布以更新螢幕閱讀器進度說明
	p.setup = function () { // 初始化 p5.js 畫布與 Three.js 場景
		const canvas = p.createCanvas(p.windowWidth, p.windowHeight); // 建立覆蓋視窗的透明 p5.js 畫布
		overlayCanvas = canvas.elt; // 保存畫布 DOM 元素供進度狀態更新
		canvas.elt.classList.add("p5-overlay"); // 套用透明控制畫布樣式
		canvas.elt.setAttribute("aria-label", "浮島公園場景控制畫布"); // 設定畫布無障礙說明
		p.clear(); // 清除畫布背景以顯示下方 3D 場景
		islandScene = window.Scene3D.create(document.body); // 將 Three.js 場景掛入頁面本文
		const savedNickname = document.getElementById("player-nickname").value.trim().slice(0, 12) || "小島旅人"; // 讀取表單預設暱稱供多人加入
		MP.connect(SERVER_URL, { name: savedNickname, look: 0, room: '' }); // 連線到老師全班共用伺服器並自動以網頁來源當房間
		const themeButton = document.getElementById("theme-toggle"); // 取得日夜模式切換按鈕
		const characterPanel = document.getElementById("character-settings"); // 取得可收合的角色造型面板
		if (p.windowWidth <= 600) characterPanel.open = false; // 手機預設收合面板以露出完整場景
		themeButton.addEventListener("click", function () { // 監聽玩家切換日夜模式
			const isNight = themeButton.getAttribute("aria-pressed") !== "true"; // 依按鈕狀態判斷切換目標
			islandScene.setNightMode(isNight); // 將日夜狀態套用到 Three.js 場景
			themeButton.setAttribute("aria-pressed", String(isNight)); // 更新按鈕無障礙切換狀態
			themeButton.setAttribute("aria-label", isNight ? "切換白天" : "切換夜晚"); // 同步更新切換按鈕的讀屏名稱
			themeButton.querySelector(".theme-icon").textContent = isNight ? "☀" : "☾"; // 顯示目前模式對應的日月圖示
			themeButton.querySelector(".theme-label").textContent = isNight ? "切換白天" : "切換夜晚"; // 顯示下一個可切換的模式
		}); // 結束日夜模式按鈕事件
		const characterForm = document.getElementById("character-form"); // 取得玩家角色外觀表單
		characterForm.addEventListener("submit", function (event) { // 監聽玩家提交的角色造型設定
			event.preventDefault(); // 避免表單提交重新載入頁面
			const settings = { nickname: document.getElementById("player-nickname").value.trim().slice(0, 12) || "小島旅人", shirtColor: document.getElementById("player-shirt-color").value, hairColor: document.getElementById("player-hair-color").value, hairStyle: document.getElementById("player-hair-style").value, clothingStyle: document.getElementById("player-clothing-style").value, hat: document.getElementById("player-hat").checked, backpack: document.getElementById("player-backpack").checked, pet: document.getElementById("player-pet").checked }; // 讀取暱稱、髮型、衣色與配件設定
			document.getElementById("player-nickname").value = settings.nickname; // 將限制長度後的暱稱更新回輸入欄位
			islandScene.setPlayerSettings(settings); // 即時更新玩家角色模型與暱稱
			MP.rename(settings.nickname); // 以新暱稱重新加入多人房間
		}); // 結束玩家角色設定表單事件
		const quizOptions = document.getElementById("quiz-options"); // 取得英文選擇題按鈕容器
		quizOptions.addEventListener("click", function (event) { // 監聽玩家選擇的英文答案
			const option = event.target.closest("[data-option-index]"); // 找出實際被點選的選項按鈕
			if (!option || option.disabled) return; // 略過空白區域或已答對後停用的選項
			islandScene.answerStamp(Number(option.dataset.optionIndex)); // 將選項索引交由場景答案驗證
		}); // 結束英文答案點擊事件
		document.getElementById("quiz-continue").addEventListener("click", function () { // 監聽答對後繼續探索按鈕
			islandScene.dismissStampQuestion(); // 收起已完成題目的結果面板
			document.activeElement.blur(); // 將焦點從即將隱藏的按鈕移開
		}); // 結束答對後繼續探索事件
		function stampAtPointer(event) { // 判斷滑鼠位置是否落在 p5 白色膠囊標籤內
			if (!islandScene || event.button !== 0) return null; // 忽略未初始化場景或非左鍵事件
			return islandScene.getStampMarkers().find(function (marker) { return marker.visible && Math.abs(event.clientX - marker.x) <= 68 && Math.abs(event.clientY - marker.y) <= 17; }) || null; // 找出目前點擊的可見集章標籤
		} // 結束標籤命中判斷
		function onStampPointerDown(event) { // 按下集章膠囊時暫停攝影機拖曳事件
			const marker = stampAtPointer(event); // 取得滑鼠目前按下的集章標籤
			if (!marker) return; // 點擊標籤以外位置時保留一般場景控制
			pendingStampId = marker.id; // 記錄稍後要前往的集章編號
			event.preventDefault(); // 避免按住標籤時選取頁面文字
			event.stopPropagation(); // 不讓場景畫布把標籤點擊當成攝影機拖曳
		} // 結束標籤按下事件
		function onStampPointerUp(event) { // 放開集章膠囊時將角色送往對應地點
			if (pendingStampId === null) return; // 未按住集章標籤時保留場景預設行為
			event.preventDefault(); // 阻止瀏覽器對標籤執行預設事件
			event.stopPropagation(); // 避免同一次點擊再次設定普通地面目標
			islandScene.goToStamp(pendingStampId); // 沿平台與橋梁路徑前往指定集章點
			pendingStampId = null; // 清除目前按住的集章編號
		} // 結束集章標籤放開事件
		document.addEventListener("pointerdown", onStampPointerDown, true); // 在捕捉階段攔截集章膠囊的按下事件
		document.addEventListener("pointerup", onStampPointerUp, true); // 在捕捉階段處理集章標籤導航
	}; // 結束 p5.js 初始化程序
	p.draw = function () { // 執行 p5.js 每影格更新程序
		p.clear(); // 保持 p5.js 畫布透明
		if (!islandScene) return; // 場景尚未初始化時略過影格更新
		const controlsFocused = document.activeElement && document.activeElement.matches("input, button, select, textarea, summary"); // 判斷焦點是否在介面控制元件上
		const horizontalInput = controlsFocused ? 0 : Number(p.keyIsDown(p.RIGHT_ARROW) || p.keyIsDown(68)) - Number(p.keyIsDown(p.LEFT_ARROW) || p.keyIsDown(65)); // 讀取方向鍵或 D/A 水平輸入
		const forwardInput = controlsFocused ? 0 : Number(p.keyIsDown(p.UP_ARROW) || p.keyIsDown(87)) - Number(p.keyIsDown(p.DOWN_ARROW) || p.keyIsDown(83)); // 讀取方向鍵或 W/S 前後輸入
		const frameDelta = Math.min(p.deltaTime / 1000, 0.05); // 限制單影格步進以維持穩定移動速度
		islandScene.movePlayerByInput(horizontalInput, forwardInput, frameDelta); // 依相機斜視角將按鍵輸入轉成世界移動
		islandScene.render(frameDelta); // 依影格時間更新並繪製 3D 場景
		const localState = islandScene.getLocalPlayerState(); // 取得本機玩家的位置與面向
		MP.move(localState.x, localState.z, localState.r); // 回報自己的位置給全班伺服器（mp.js 自動節流）
		const stampStatus = islandScene.getStampStatus(); // 取得目前集章進度
		if (stampStatus.count !== lastProgressSent) { // 進度有變化時才回報答題數
			lastProgressSent = stampStatus.count; // 記錄已回報的答題數
			MP.progress(stampStatus.count, stampStatus.count); // 回報答對題數與首次答對數給伺服器排行榜
		} // 結束進度回報
		const markers = islandScene.getStampMarkers(); // 取得五個集章膠囊標籤的投影座標
		const status = islandScene.getStampStatus(); // 取得印章完成數量與最近完成的說明
		overlayCanvas.setAttribute("aria-label", "浮島公園集章進度：" + status.count + "/" + status.total); // 讓螢幕閱讀器讀出目前集章數量
		drawStampOverlay(p, markers, status); // 以 p5.js 畫出標籤與左上集章進度
		updateQuizPanel(status); // 依抵達地點更新英文題目與作答回饋
		updateStampInfo(status); // 更新畫面下方的地點說明或集滿訊息
	}; // 結束 p5.js 動畫迴圈
	p.mouseWheel = function (event) { // 以滑鼠滾輪調整場景縮放
		viewSize = p.constrain(viewSize + event.delta * 0.001, 0.65, 1.8); // 限制縮放倍率並更新 viewSize
		if (islandScene) islandScene.setViewSize(viewSize); // 將縮放比例套用到透視攝影機
		return false; // 阻止瀏覽器頁面隨滾輪捲動
	}; // 結束滾輪縮放事件
	p.windowResized = function () { // 視窗尺寸改變時同步調整兩個畫布
		p.resizeCanvas(p.windowWidth, p.windowHeight); // 更新 p5.js 畫布尺寸
		if (islandScene) islandScene.resize(p.windowWidth, p.windowHeight); // 更新 Three.js 攝影機比例與畫布尺寸
	}; // 結束視窗尺寸更新事件
}; // 結束 p5.js 實例模式控制器
new p5(islandSketch); // 啟動 p5.js 場景動畫
function drawStampOverlay(p, markers, status) { // 使用 p5.js 繪製五個標籤和集章進度
	p.push(); // 保存 p5 畫布繪圖狀態
	p.rectMode(p.CENTER); // 將白色標籤以中心點定位
	p.textAlign(p.CENTER, p.CENTER); // 將標籤編號與名稱置中
	p.textFont("sans-serif"); // 設定清楚易讀的標籤字型
	markers.forEach(function (marker) { // 逐一繪製畫面內的地點膠囊標籤
		if (!marker.visible) return; // 略過目前攝影機外的集章標籤
		p.stroke(255, 190); // 設定標籤與地面間的淡色連接線
		p.strokeWeight(1); // 設定標籤連接線粗細
		p.line(marker.groundX, marker.groundY, marker.x, marker.y + 16); // 連接標籤與地面橘色印章環
		p.noStroke(); // 移除白色膠囊標籤外框
		p.fill(255, 247); // 設定高對比白色半透明標籤底色
		p.rect(marker.x, marker.y, 136, 34, 17); // 繪製白色圓角集章標籤
		p.fill(marker.complete ? "#35a86b" : "#ed812f"); // 依完成狀態設定編號顏色
		p.circle(marker.x - 49, marker.y, 22); // 繪製編號識別圓點
		p.fill(255); // 設定白色標籤編號文字
		p.textSize(10); // 設定集章編號字級
		p.text(String(marker.id).padStart(2, "0"), marker.x - 49, marker.y); // 顯示兩位數集章編號
		p.fill("#2f5055"); // 設定地點名稱文字顏色
		p.textSize(12); // 設定地點名稱字級
		p.text(marker.name, marker.x + 14, marker.y, 76, 26); // 顯示集章地點名稱
	}); // 結束 p5 集章標籤繪製
	p.rectMode(p.CORNER); // 將進度膠囊改用左上角座標
	const margin = 24; // 設定左上進度膠囊的水平位置
	const progressY = 98; // 設定進度膠囊位於標題下方
	p.fill(255, 245); // 設定進度膠囊白色底色
	p.noStroke(); // 移除進度膠囊外框
	p.rect(margin, progressY, 218, 38, 19); // 繪製左上角集章進度膠囊
	p.textAlign(p.LEFT, p.CENTER); // 將進度數字靠左排列
	p.fill("#31565a"); // 設定進度說明文字顏色
	p.textSize(12); // 設定進度文字字級
	p.text("集章", margin + 13, progressY + 19); // 顯示集章進度標題
	p.text(String(status.count) + "/" + String(status.total), margin + 52, progressY + 19); // 顯示目前完成數與總數
	status.progress.forEach(function (answerState, index) { // 逐一繪製五個集章答題狀態
		const markerX = margin + 104 + index * 20; // 計算單一進度符號水平位置
		p.fill(answerState === "correct" ? "#35a86b" : answerState === "wrong" ? "#d94c43" : "#f2d6ad"); // 依答對答錯或未作答設定符號底色
		p.circle(markerX, progressY + 19, 15); // 繪製單題進度圓底色
		p.fill(answerState === "pending" ? "#52666a" : "#ffffff"); // 依完成狀態設定編號或符號文字顏色
		p.textAlign(p.CENTER, p.CENTER); // 將進度符號置中
		p.textSize(answerState === "pending" ? 9 : 12); // 設定題號或勾叉符號字級
		p.text(answerState === "correct" ? "✓" : answerState === "wrong" ? "×" : String(index + 1), markerX, progressY + 19); // 顯示答對勾號答錯叉號或題號
	}); // 結束五個進度印記繪製
	if (status.complete) { // 判斷五個印章是否全部收集完成
		p.rectMode(p.CENTER); // 將完成訊息放在畫面下方中央
		p.fill(255, 248); // 設定完成訊息白色底板
		p.rect(p.width / 2, p.height - 100, Math.min(360, p.width - 32), 46, 23); // 繪製集滿完成訊息膠囊
		p.fill("#238453"); // 設定深綠色完成訊息
		p.textAlign(p.CENTER, p.CENTER); // 將完成訊息置中
		p.textSize(15); // 設定完成訊息字級
		p.text("太棒了！五個集章點全部完成！", p.width / 2, p.height - 100); // 顯示全部印章收集完成
	} // 結束集章完成提示
	p.pop(); // 還原 p5 畫布繪圖狀態
} // 結束 p5 集章標籤和進度繪製
function updateStampInfo(status) { // 更新畫面下方的集章地點說明
	const panel = document.getElementById("stamp-info"); // 取得地點說明訊息面板
	if (status.complete) { // 判斷所有集章是否完成
		panel.hidden = false; // 顯示集滿五個印章的完成說明
		panel.textContent = "太棒了！五個集章點全部完成，浮島公園探索成功！"; // 顯示全部集滿的完成訊息
		return; // 完成訊息優先於單一地點說明
	} // 結束集滿完成狀態
	if (!status.lastStamped || panel.dataset.stampId === String(status.lastStamped.id)) return; // 沒有新印章時保留目前說明
	panel.dataset.stampId = String(status.lastStamped.id); // 記錄最後完成的集章編號避免重複更新
	panel.hidden = false; // 顯示最新完成地點的說明面板
	panel.textContent = "第 " + String(status.lastStamped.id).padStart(2, "0") + " 站・" + status.lastStamped.name + "\n" + status.lastStamped.description; // 顯示地點名稱與探索說明
} // 結束集章說明面板更新
function updateQuizPanel(status) { // 更新目前集章地點的英文選擇題與作答狀態
	const panel = document.getElementById("quiz-panel"); // 取得集章英文題目面板
	const question = status.activeQuestion; // 取得目前正在作答或已答對的題目
	if (!question) { panel.hidden = true; return; } // 沒有待答題目時隱藏面板
	panel.hidden = false; // 顯示目前集章地點題目
	if (panel.dataset.questionId !== String(question.id)) { // 切換地點時更新題幹與四個選項
		panel.dataset.questionId = String(question.id); // 記錄目前題目編號
		document.getElementById("quiz-location").textContent = String(question.id).padStart(2, "0") + " · " + question.name; // 顯示集章序號與地點名稱
		document.getElementById("quiz-question").textContent = question.question; // 顯示英文題目
		const options = document.getElementById("quiz-options"); // 取得選項按鈕容器
		options.replaceChildren(); // 移除上一地點的答案選項
		question.options.forEach(function (answer, index) { // 逐一建立四個英文選項
			const button = document.createElement("button"); // 建立單一答案按鈕
			button.type = "button"; // 避免答案按鈕送出其他表單
			button.className = "quiz-option"; // 套用英文選項按鈕樣式
			button.dataset.optionIndex = String(index); // 儲存答案索引供事件處理
			button.textContent = String.fromCharCode(65 + index) + ". " + answer; // 顯示 A 至 D 選項文字
			options.appendChild(button); // 將英文答案加入選項容器
		}); // 結束四個答案選項建立
	} // 結束題目內容更新
	document.querySelectorAll("#quiz-options .quiz-option").forEach(function (button) { // 更新目前題目的四個選項狀態
		const index = Number(button.dataset.optionIndex); // 取得目前選項索引
		button.disabled = question.complete; // 答對後停用所有答案避免重複蓋章
		button.classList.toggle("is-wrong", question.lastAnswerCorrect === false && question.lastAnswer === index); // 答錯時標記所選選項
		button.classList.toggle("is-correct", question.complete && question.answer === index); // 答對時標記正確選項
	}); // 結束選項狀態更新
	const feedback = document.getElementById("quiz-feedback"); // 取得作答回饋文字區
	feedback.textContent = question.complete ? "✓ 答對了！橘色印章已蓋上。" : question.lastAnswerCorrect === false ? "× 答錯了，再試一次！" : "請選出正確答案。"; // 顯示勾號叉號或作答提示
	feedback.classList.toggle("is-correct", question.complete); // 答對時套用綠色勾號樣式
	feedback.classList.toggle("is-wrong", question.lastAnswerCorrect === false && !question.complete); // 答錯時套用紅色叉號樣式
	document.getElementById("quiz-continue").hidden = !question.complete; // 僅在答對後顯示繼續探索按鈕
} // 結束英文題目和作答回饋更新
