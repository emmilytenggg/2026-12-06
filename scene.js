window.Scene3D = (function () { // 建立供 p5.js 呼叫的 Three.js 場景模組
	const THREE = window.THREE; // 取得頁面載入的 Three.js 函式庫
	const PLATFORM_HALF = 5.2; // 設定方形平台半邊長
	const PLATFORM_TOP = 0.58; // 設定平台行走表面高度
	const PLATFORM_COLORS = ["#c5b800", "#168d32", "#d94f0b"]; // 依飽和色輪配置濃黃、翠綠與亮橘平台
	const PLAYER_COLLISION_RADIUS = 0.28; // 設定玩家膠囊模型的水平碰撞半徑
	const ISLANDS = [{ x: -8, z: 3 }, { x: 8, z: 3 }, { x: 0, z: -11 }]; // 設定三座平台的三角形排列位置
	const CONNECTIONS = [[0, 1], [1, 2], [2, 0]]; // 設定連接三座平台的三座橋梁
	const BRIDGE_WIDTH = 2.25; // 設定黃色欄杆橋的通行寬度
	function material(color, roughness) { // 建立標準光照材質
		return new THREE.MeshStandardMaterial({ color: color, roughness: roughness === undefined ? 0.82 : roughness }); // 回傳指定顏色與粗糙度的材質
	} // 結束標準材質建立函式
	function addMesh(scene, geometry, surface, position, castShadow) { // 建立並放置場景網格物件
		const mesh = new THREE.Mesh(geometry, surface); // 使用幾何與材質建立網格
		mesh.position.set(position.x, position.y, position.z); // 設定網格在場景中的座標
		mesh.castShadow = castShadow !== false; // 預設讓網格投下柔和陰影
		mesh.receiveShadow = true; // 讓網格接收其他物件的陰影
		scene.add(mesh); // 將網格加入 Three.js 場景
		return mesh; // 回傳建立完成的網格
	} // 結束場景網格建立函式
	function createStripeTexture() { // 建立黃黑相間的斜紋貼圖
		const canvas = document.createElement("canvas"); // 建立離屏貼圖畫布
		canvas.width = 256; // 設定貼圖畫布寬度
		canvas.height = 128; // 設定貼圖畫布高度
		const context = canvas.getContext("2d"); // 取得貼圖畫布的 2D 繪圖環境
		context.fillStyle = "#f2c437"; // 設定斜紋底色為黃色
		context.fillRect(0, 0, canvas.width, canvas.height); // 填滿整張黃色貼圖
		context.strokeStyle = "#26343a"; // 設定斜紋顏色為深灰黑
		context.lineWidth = 26; // 設定斜紋寬度
		for (let x = -128; x < 384; x += 56) { // 逐一排列斜紋線條
			context.beginPath(); // 開始繪製單一斜紋
			context.moveTo(x, canvas.height); // 設定斜紋起點
			context.lineTo(x + 128, 0); // 設定斜紋終點
			context.stroke(); // 繪製目前斜紋線條
		} // 結束斜紋線條繪製
		const texture = new THREE.CanvasTexture(canvas); // 將畫布轉為 Three.js 貼圖
		texture.wrapS = THREE.RepeatWrapping; // 啟用貼圖水平重複
		texture.wrapT = THREE.RepeatWrapping; // 啟用貼圖垂直重複
		texture.repeat.set(2, 1); // 設定貼圖重複密度
		texture.encoding = THREE.sRGBEncoding; // 設定貼圖色彩空間
		return texture; // 回傳黃黑斜紋貼圖
	} // 結束斜紋貼圖建立函式
	function bridgeLayout(startCenter, endCenter) { // 計算兩座方形平台間的橋梁路徑
		const dx = endCenter.x - startCenter.x; // 計算平台中心的水平差距
		const dz = endCenter.z - startCenter.z; // 計算平台中心的深度差距
		const length = Math.hypot(dx, dz); // 計算平台中心間的直線距離
		const direction = { x: dx / length, z: dz / length }; // 計算橋梁方向的單位向量
		const edgeDistance = PLATFORM_HALF / Math.max(Math.abs(direction.x), Math.abs(direction.z)); // 計算方形平台沿橋向的邊界距離
		const inset = 0.2; // 讓橋梁端點稍微伸入平台以保持行走連接
		const start = { x: startCenter.x + direction.x * (edgeDistance - inset), z: startCenter.z + direction.z * (edgeDistance - inset) }; // 設定橋梁起點位置
		const end = { x: endCenter.x - direction.x * (edgeDistance - inset), z: endCenter.z - direction.z * (edgeDistance - inset) }; // 設定橋梁終點位置
		const bridgeLength = Math.hypot(end.x - start.x, end.z - start.z); // 計算橋面實際長度
		return { start: start, end: end, direction: direction, length: bridgeLength, center: { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 } }; // 回傳橋梁位置與方向資料
	} // 結束橋梁路徑計算函式
	function addPlatform(scene, center, index, stripeTexture, walkableSurfaces) { // 建立浮在水面上的方形平台
		const striped = new THREE.MeshStandardMaterial({ map: stripeTexture, roughness: 0.9 }); // 建立黃黑斜紋側面材質
		const materials = [striped, striped, material("#d9b346"), material("#78603b"), striped, striped]; // 安排方塊側面斜紋與上下表面材質
		const base = addMesh(scene, new THREE.BoxGeometry(PLATFORM_HALF * 2, 0.78, PLATFORM_HALF * 2), materials, { x: center.x, y: 0.03, z: center.z }); // 建立方形浮島的斜紋基座
		base.receiveShadow = true; // 讓平台基座接收陰影
		const deck = addMesh(scene, new THREE.BoxGeometry(PLATFORM_HALF * 2 - 0.18, 0.18, PLATFORM_HALF * 2 - 0.18), material(PLATFORM_COLORS[index]), { x: center.x, y: 0.49, z: center.z }); // 鋪設色輪黃綠橘飽和方形平台表面
		deck.userData.islandIndex = index; // 記錄平台編號供點擊路徑規劃使用
		walkableSurfaces.push(deck); // 記錄平台表面供玩家點擊移動
		const trimMaterial = material("#f1cb73"); // 建立飽和淺金色平台邊框材質
		const trimHalf = PLATFORM_HALF - 0.07; // 設定平台邊框中心距離
		const trimEdges = [{ x: center.x, z: center.z - trimHalf, width: PLATFORM_HALF * 2, depth: 0.14 }, { x: center.x, z: center.z + trimHalf, width: PLATFORM_HALF * 2, depth: 0.14 }, { x: center.x - trimHalf, z: center.z, width: 0.14, depth: PLATFORM_HALF * 2 }, { x: center.x + trimHalf, z: center.z, width: 0.14, depth: PLATFORM_HALF * 2 }]; // 設定方形平台四側的細邊框
		trimEdges.forEach(function (edge) { addMesh(scene, new THREE.BoxGeometry(edge.width, 0.07, edge.depth), trimMaterial, { x: edge.x, y: 0.615, z: edge.z }, false); }); // 只沿平台四周安裝邊框並露出木質表面
	} // 結束方形浮島建立函式
	function addBridge(scene, bridge, walkableSurfaces, obstacles) { // 建立連接平台且附有黃色欄杆的橋
		const group = new THREE.Group(); // 建立橋梁局部座標群組
		group.position.set(bridge.center.x, 0, bridge.center.z); // 將橋梁群組放在橋面中心
		group.rotation.y = -Math.atan2(bridge.direction.z, bridge.direction.x); // 將橋梁長軸轉向另一座平台
		const deck = addMesh(group, new THREE.BoxGeometry(bridge.length + 0.5, 0.22, BRIDGE_WIDTH), material("#ae6933"), { x: 0, y: 0.58, z: 0 }); // 建立飽和暖棕木製橋面
		deck.receiveShadow = true; // 讓橋面接收柔和陰影
		deck.userData.bridgeLayout = bridge; // 保存橋梁端點供玩家尋路使用
		walkableSurfaces.push(deck); // 記錄橋面供玩家點擊移動
		[-1, 1].forEach(function (side) { // 在橋面兩側加裝黃色護欄
			const railZ = side * (BRIDGE_WIDTH / 2 - 0.08); // 計算欄杆側邊位置
			addMesh(group, new THREE.BoxGeometry(bridge.length + 0.35, 0.12, 0.12), material("#efbd38"), { x: 0, y: 1.38, z: railZ }); // 建立黃色水平扶手
			for (let x = -bridge.length / 2 + 0.32; x <= bridge.length / 2; x += 0.75) { // 沿橋梁排列黃色欄杆柱
				addMesh(group, new THREE.BoxGeometry(0.11, 0.78, 0.11), material("#e9b632"), { x: x, y: 0.99, z: railZ }); // 建立單支黃色欄杆柱
				obstacles.push({ x: bridge.center.x + bridge.direction.x * x - bridge.direction.z * railZ, z: bridge.center.z + bridge.direction.z * x + bridge.direction.x * railZ, radius: 0.16 }); // 將橋欄加入玩家碰撞清單
			} // 結束橋梁欄杆柱排列
		}); // 結束兩側欄杆建立
		scene.add(group); // 將完整橋梁加入場景
	} // 結束橋梁建立函式
	function addTree(scene, x, z, autumn, obstacles) { // 建立落羽松圓柱樹幹與層疊尖塔樹冠
		addMesh(scene, new THREE.CylinderGeometry(0.12, 0.3, 3.5, 8), material("#805038"), { x: x, y: 1.95, z: z }); // 建立高挑漸粗的落羽松樹幹
		const colors = autumn ? ["#96351f", "#b9431c", "#ce5c1e", "#a84b21", "#d77b20"] : ["#07543c", "#08704a", "#0b8050", "#138d54", "#278f4d"]; // 選擇濃綠或秋色落羽松葉片
		const layers = [{ radius: 1.02, height: 1.05, y: 1.35 }, { radius: 0.88, height: 1.0, y: 1.98 }, { radius: 0.71, height: 0.92, y: 2.56 }, { radius: 0.53, height: 0.82, y: 3.09 }, { radius: 0.34, height: 0.72, y: 3.58 }]; // 設定由寬至窄的五層羽狀樹冠
		layers.forEach(function (layer, index) { // 逐層建立落羽松錐形枝葉
			const canopy = addMesh(scene, new THREE.ConeGeometry(layer.radius, layer.height, 8, 1), material(colors[index], 0.9), { x: x, y: layer.y, z: z }); // 建立飽和色低多邊形錐形枝葉
			canopy.rotation.y = index * 0.37; // 交錯旋轉枝葉層以呈現落羽松輪廓
		}); // 結束五層落羽松樹冠建立
		obstacles.push({ x: x, z: z, radius: 0.82 }); // 記錄樹木位置供景物避讓配置使用
	} // 結束低多邊形樹木建立函式
	function addBench(scene, x, z, obstacles) { // 使用方塊組成公園長椅並記錄碰撞位置
		obstacles.push({ x: x, z: z, radius: 0.96 }); // 將長椅加入玩家碰撞清單
		const wood = material("#bd5632"); // 建立飽和赤陶色木材材質
		for (let index = 0; index < 3; index += 1) { // 排列三條長椅座板
			addMesh(scene, new THREE.BoxGeometry(1.7, 0.12, 0.22), wood, { x: x, y: 0.92, z: z + (index - 1) * 0.22 }); // 建立一條木製座板
		} // 結束長椅座板排列
		for (let index = 0; index < 3; index += 1) { // 排列三條長椅靠背板
			addMesh(scene, new THREE.BoxGeometry(1.7, 0.13, 0.14), wood, { x: x, y: 1.18 + index * 0.18, z: z - 0.34 }); // 建立一條木製靠背板
		} // 結束長椅靠背排列
		[-0.62, 0.62].forEach(function (offset) { // 在座板兩側安裝椅腳
			addMesh(scene, new THREE.BoxGeometry(0.13, 0.66, 0.16), material("#53666a"), { x: x + offset, y: 0.65, z: z - 0.02 }); // 建立金屬長椅支架
		}); // 結束長椅椅腳建立
	} // 結束長椅建立函式
	function addLamp(scene, x, z, obstacles) { // 使用圓柱與多面球體建立可照亮夜景的路燈
		obstacles.push({ x: x, z: z, radius: 0.27 }); // 將燈柱加入玩家碰撞清單
		addMesh(scene, new THREE.CylinderGeometry(0.055, 0.09, 2.45, 7), material("#50666b"), { x: x, y: 1.8, z: z }); // 建立細長金屬燈柱
		addMesh(scene, new THREE.BoxGeometry(0.5, 0.07, 0.08), material("#50666b"), { x: x - 0.2, y: 2.95, z: z }); // 建立燈具金屬橫臂
		const glow = new THREE.MeshStandardMaterial({ color: "#ffe69a", emissive: "#e9b64f", emissiveIntensity: 0.35, roughness: 0.35 }); // 建立柔暖發光燈罩材質
		addMesh(scene, new THREE.IcosahedronGeometry(0.22, 1), glow, { x: x - 0.4, y: 2.87, z: z }); // 建立低多邊形球狀燈罩
		const light = new THREE.PointLight("#ffd77b", 0.35, 7, 2); // 建立日間微亮且夜間增亮的路燈光源
		light.position.set(x - 0.4, 2.82, z); // 將點光源放在燈罩內
		scene.add(light); // 將路燈光源加入場景
		return { light: light, glow: glow }; // 回傳燈光與燈罩材質供日夜切換
	} // 結束公園路燈建立函式
	function addTreeSet(scene, center, autumn, obstacles) { // 在一座平台配置常綠與秋色落羽松
		addTree(scene, center.x - 2.2, center.z + 1.3, autumn, obstacles); // 在平台一側種植落羽松
		addTree(scene, center.x + 2.1, center.z + 1.45, !autumn, obstacles); // 在平台另一側種植另一季節色系落羽松
	} // 結束平台樹木配置函式
	function createCapsule(height, radius, surface) { // 使用圓柱與兩個球冠建立膠囊肢體
		const group = new THREE.Group(); // 建立膠囊部件群組
		const cylinderHeight = Math.max(height - radius * 2, 0.01); // 計算膠囊中段圓柱高度
		const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, cylinderHeight, 8), surface); // 建立膠囊中段圓柱
		cylinder.position.y = 0; // 將圓柱置於膠囊中心
		cylinder.castShadow = true; // 讓圓柱部件投下陰影
		group.add(cylinder); // 將圓柱加入膠囊群組
		const capGeometry = new THREE.SphereGeometry(radius, 10, 8); // 建立膠囊兩端的球形幾何
		const upperCap = new THREE.Mesh(capGeometry, surface); // 建立膠囊上端球冠
		upperCap.position.y = cylinderHeight / 2; // 將上端球冠接到圓柱頂端
		upperCap.castShadow = true; // 讓上端球冠投下陰影
		group.add(upperCap); // 將上端球冠加入膠囊群組
		const lowerCap = new THREE.Mesh(capGeometry, surface); // 建立膠囊下端球冠
		lowerCap.position.y = -cylinderHeight / 2; // 將下端球冠接到圓柱底端
		lowerCap.castShadow = true; // 讓下端球冠投下陰影
		group.add(lowerCap); // 將下端球冠加入膠囊群組
		return group; // 回傳完整膠囊部件
	} // 結束膠囊部件建立函式
	function createLimb(parent, x, y, z, upperLength, lowerLength, radius, surface, isFoot) { // 建立含關節的手臂或腿
		const root = new THREE.Group(); // 建立肩膀或髖部根關節
		root.position.set(x, y, z); // 設定肢體根關節位置
		parent.add(root); // 將根關節加入角色骨架
		const upper = createCapsule(upperLength, radius, surface); // 建立上臂或大腿膠囊
		upper.position.y = -upperLength / 2; // 將上段膠囊置於根關節下方
		root.add(upper); // 將上段肢體加入根關節
		const joint = new THREE.Group(); // 建立手肘或膝蓋關節群組
		joint.position.y = -upperLength; // 將關節放在上段肢體末端
		root.add(joint); // 將關節加入根關節
		const jointBall = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.08, 8, 6), surface); // 建立肘膝圓球關節
		jointBall.castShadow = true; // 讓關節球投下陰影
		joint.add(jointBall); // 將關節球加入肘膝位置
		const lower = createCapsule(lowerLength, radius * 0.88, surface); // 建立前臂或小腿膠囊
		lower.position.y = -lowerLength / 2; // 將下段膠囊置於關節下方
		joint.add(lower); // 將下段肢體加入關節群組
		const end = new THREE.Group(); // 建立手腕或腳踝末端群組
		end.position.y = -lowerLength; // 將末端關節接到下段肢體底端
		joint.add(end); // 將末端關節加入肘膝群組
		const palmOrShoe = createCapsule(isFoot ? 0.22 : 0.14, radius * 0.8, surface); // 建立膠囊手掌或腳掌
		palmOrShoe.position.set(0, -0.02, isFoot ? 0.08 : 0.02); // 將手掌或腳掌接到末端關節
		if (isFoot) palmOrShoe.rotation.x = Math.PI / 2; // 將腳掌轉為向前伸展
		end.add(palmOrShoe); // 將手掌或腳掌加入末端群組
		return { root: root, joint: joint, end: end }; // 回傳根部、肘膝與腕踝關節
	} // 結束關節肢體建立函式
	function createPolkaMaterial(baseColor) { // 建立紅底白點的洋裝布料貼圖
		const canvas = document.createElement("canvas"); // 建立洋裝圖樣離屏畫布
		canvas.width = 128; // 設定布料貼圖寬度
		canvas.height = 128; // 設定布料貼圖高度
		const context = canvas.getContext("2d"); // 取得洋裝貼圖繪圖環境
		context.fillStyle = baseColor || "#d9444f"; // 設定洋裝底色並保留顏色自訂
		context.fillRect(0, 0, canvas.width, canvas.height); // 填滿洋裝底色
		context.fillStyle = "#fff8e9"; // 設定白色圓點
		[[24, 24], [72, 22], [112, 52], [40, 76], [91, 101], [12, 118], [120, 122]].forEach(function (dot) { context.beginPath(); context.arc(dot[0], dot[1], 6, 0, Math.PI * 2); context.fill(); }); // 繪製規律白色圓點
		const texture = new THREE.CanvasTexture(canvas); // 將洋裝圖樣畫布轉為貼圖
		texture.wrapS = THREE.RepeatWrapping; // 啟用布料貼圖水平重複
		texture.wrapT = THREE.RepeatWrapping; // 啟用布料貼圖垂直重複
		texture.repeat.set(2, 2); // 設定白點圖樣密度
		texture.encoding = THREE.sRGBEncoding; // 設定布料貼圖色彩空間
		return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.82 }); // 回傳紅底白點洋裝材質
	} // 結束洋裝圖樣材質建立函式
	function createHusky(parent, skin) { // 建立跟隨玩家的灰白哈士奇
		const pet = new THREE.Group(); // 建立哈士奇根物件
		pet.position.set(0.76, 0, 0.32); // 將哈士奇放在玩家側後方
		const coat = material("#d9e1e2", 0.9); // 建立哈士奇白灰色毛皮材質
		const darkCoat = material("#626f7b", 0.9); // 建立哈士奇深灰背毛材質
		const body = createCapsule(0.48, 0.15, coat); // 建立哈士奇膠囊身體
		body.position.set(0, 0.38, 0); // 設定哈士奇身體高度
		body.rotation.z = Math.PI / 2; // 將膠囊身體轉為水平方向
		pet.add(body); // 將身體加入哈士奇
		const back = addMesh(pet, new THREE.IcosahedronGeometry(0.16, 1), darkCoat, { x: 0, y: 0.48, z: -0.02 }); // 加上哈士奇背部深灰毛色
		back.scale.set(1.35, 0.7, 1.5); // 將背部毛色調整成貼身斑塊
		const head = addMesh(pet, new THREE.IcosahedronGeometry(0.17, 1), coat, { x: 0, y: 0.5, z: 0.29 }); // 建立哈士奇多面球頭
		const mask = addMesh(pet, new THREE.IcosahedronGeometry(0.085, 0), darkCoat, { x: 0, y: 0.49, z: 0.43 }); // 建立哈士奇標誌性深色臉部面罩
		mask.scale.set(0.8, 1.2, 0.45); // 將臉部面罩塑成縱向形狀
		[-1, 1].forEach(function (side) { // 建立哈士奇耳朵與腿部
			const ear = addMesh(pet, new THREE.ConeGeometry(0.065, 0.16, 5), darkCoat, { x: side * 0.11, y: 0.68, z: 0.27 }); // 建立尖耳朵
			ear.rotation.z = side * -0.2; // 讓耳朵稍微向外傾斜
			const eye = addMesh(pet, new THREE.SphereGeometry(0.018, 8, 6), material("#182b38"), { x: side * 0.065, y: 0.55, z: 0.43 }); // 建立深色眼睛
			const frontLeg = createLimb(pet, side * 0.1, 0.34, 0.14, 0.17, 0.14, 0.045, coat, false); // 建立哈士奇前腿關節
			const rearLeg = createLimb(pet, side * 0.1, 0.34, -0.17, 0.17, 0.14, 0.045, coat, false); // 建立哈士奇後腿關節
			pet.userData.legs = pet.userData.legs || []; // 初始化寵物步行關節清單
			pet.userData.legs.push(frontLeg, rearLeg); // 記錄哈士奇四肢供步行動畫使用
		}); // 結束哈士奇耳朵與腿部建立
		const nose = addMesh(pet, new THREE.SphereGeometry(0.035, 8, 6), material("#26323a"), { x: 0, y: 0.44, z: 0.51 }); // 建立黑色鼻頭
		const tail = addMesh(pet, new THREE.ConeGeometry(0.09, 0.36, 6), darkCoat, { x: 0, y: 0.55, z: -0.32 }); // 建立向上翹起的蓬鬆尾巴
		tail.rotation.x = Math.PI / 2.3; // 將尾巴轉向身體後方
		const leash = addCylinderBetween(parent, { x: 0.2, y: 1.15, z: 0.02 }, { x: 0.76, y: 0.65, z: 0.32 }, 0.012, material("#e9c15c")); // 建立連接玩家與哈士奇的牽繩
		parent.add(pet); // 將哈士奇加入玩家角色
		return pet; // 回傳哈士奇模型
	} // 結束哈士奇建立函式
	function createCharacter(options) { // 依玩家設定建立球頭膠囊身角色
		const settings = Object.assign({ nickname: "小島旅人", shirtColor: "#158c91", hairColor: "#382820", hairStyle: "long", clothingStyle: "dress", hat: false, backpack: false, pet: false, seated: false }, options || {}); // 合併服裝髮型與配件預設值
		const group = new THREE.Group(); // 建立角色根群組
		const skin = material("#e7b08b", 0.88); // 建立自然膚色材質
		const shirt = material(settings.shirtColor, 0.86); // 建立可自訂上衣顏色材質
		const pants = material("#344e67", 0.86); // 建立時尚深藍下身材質
		const hair = material(settings.hairColor, 0.9); // 建立可自訂髮色材質
		const clothing = settings.clothingStyle === "dress" ? createPolkaMaterial(settings.shirtColor || "#d9444f") : shirt; // 為洋裝套用白點布料並保留自訂底色
		const seated = settings.seated === true; // 記錄角色是否採用騎乘坐姿
		const torso = createCapsule(0.66, 0.22, settings.clothingStyle === "swimwear" ? skin : clothing); // 建立高度為頭部直徑一點五倍的膠囊身體
		torso.position.set(0, 1.17, 0); // 將身體放在髖部與肩膀之間
		if (seated) torso.rotation.x = -0.16; // 讓騎士身體微向前傾
		group.add(torso); // 將膠囊身體加入角色
		if (settings.clothingStyle === "dress") { // 依洋裝款式建立裙擺
			const skirt = addMesh(group, new THREE.ConeGeometry(0.43, 0.48, 12, 1, true), clothing, { x: 0, y: 0.87, z: 0 }); // 建立紅底白點的洋裝裙擺
			const waist = addMesh(group, new THREE.CylinderGeometry(0.23, 0.28, 0.1, 12), material(settings.shirtColor), { x: 0, y: 1.0, z: 0 }); // 加上強調腰線的時尚腰帶
		} // 結束洋裝裙擺建立
		if (settings.clothingStyle === "swimwear") { // 依運動泳裝款式建立適度包覆的兩件式造型
			addMesh(group, new THREE.BoxGeometry(0.48, 0.23, 0.31), shirt, { x: 0, y: 1.24, z: 0.015 }); // 建立包覆完整的泳裝上衣
			addMesh(group, new THREE.BoxGeometry(0.44, 0.2, 0.3), material(settings.shirtColor), { x: 0, y: 0.91, z: 0.015 }); // 建立高腰泳裝下身
		} // 結束運動泳裝建立
		if (settings.clothingStyle === "sleeveless") { // 依無袖款式加上俐落衣領細節
			addMesh(group, new THREE.BoxGeometry(0.19, 0.08, 0.3), material("#f4d28a"), { x: 0, y: 1.49, z: 0.08 }, false); // 加上無袖上衣的淺金色領口飾片
		} // 結束無袖服裝細節
		const head = new THREE.Group(); // 建立頭部與頭髮的群組
		head.position.set(0, 1.73, 0); // 設定球形頭部中心位置
		const headBall = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), skin); // 使用球體建立頭部且直徑為零點四四
		headBall.castShadow = true; // 讓頭部球體投下陰影
		head.add(headBall); // 將頭部球體加入頭部群組
		const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.232, 12, 9, 0, Math.PI * 2, 0, Math.PI * 0.56), hair); // 建立覆蓋頭頂的髮帽
		hairCap.position.y = 0.02; // 將髮帽稍微抬高
		hairCap.castShadow = true; // 讓頭髮投下陰影
		head.add(hairCap); // 將髮帽加入頭部群組
		if (settings.hairStyle === "long") { // 建立披肩長髮造型
			[-1, 1].forEach(function (side) { const lock = createCapsule(0.48, 0.075, hair); lock.position.set(side * 0.17, -0.22, -0.02); head.add(lock); }); // 在臉部兩側加入長髮髮束
		} // 結束長髮造型
		if (settings.hairStyle === "ponytail") { // 建立俐落馬尾髮型
			const ponytail = createCapsule(0.42, 0.09, hair); // 建立膠囊馬尾髮束
			ponytail.position.set(0, -0.16, -0.2); // 將馬尾放在頭部後側
			ponytail.rotation.x = -0.45; // 讓馬尾向後翹起
			head.add(ponytail); // 將馬尾加入頭部群組
		} // 結束馬尾造型
		if (settings.hairStyle === "curls") { // 建立蓬鬆捲髮造型
			[-1, 0, 1].forEach(function (side) { const curl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 1), hair); curl.position.set(side * 0.15, 0.1, -0.05); head.add(curl); }); // 在頭頂排列多顆捲髮球
		} // 結束捲髮造型
		if (settings.hairStyle === "bob") { // 建立俐落短鮑伯髮型
			const bob = new THREE.Mesh(new THREE.SphereGeometry(0.236, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.78), hair); // 建立包覆兩側的短髮輪廓
			bob.position.y = -0.02; // 將短髮下緣落在耳朵附近
			head.add(bob); // 將短髮輪廓加入頭部群組
		} // 結束短鮑伯髮型
		[-1, 1].forEach(function (side) { // 在臉部建立左右眼睛
			const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), material("#24313a")); // 建立深色球形眼睛
			eye.position.set(side * 0.075, -0.015, 0.205); // 將眼睛放在臉部前方
			head.add(eye); // 將眼睛加入頭部群組
		}); // 結束角色眼睛建立
		if (settings.hat) { // 依玩家設定決定是否配戴帽子
			const hat = material("#e05b4f", 0.75); // 建立時尚珊瑚紅帽子材質
			addMesh(head, new THREE.CylinderGeometry(0.27, 0.27, 0.045, 12), hat, { x: 0, y: 0.22, z: 0 }); // 建立帽沿
			addMesh(head, new THREE.CylinderGeometry(0.16, 0.19, 0.18, 10), hat, { x: 0, y: 0.31, z: 0 }); // 建立帽冠
			hairCap.visible = false; // 戴帽時隱藏帽子下的髮帽
		} // 結束帽子配件設定
		group.add(head); // 將頭部群組加入角色骨架
		if (settings.backpack) { // 依玩家設定決定是否背著背包
			addMesh(group, new THREE.BoxGeometry(0.36, 0.42, 0.18), material("#d99441"), { x: 0, y: 1.1, z: -0.25 }); // 建立時尚方形後背包
			[-1, 1].forEach(function (side) { addMesh(group, new THREE.BoxGeometry(0.055, 0.4, 0.05), material("#8b6038"), { x: side * 0.15, y: 1.12, z: -0.15 }); }); // 加上背包肩帶
		} // 結束背包配件設定
		const arms = [-1, 1].map(function (side) { return createLimb(group, side * 0.25, 1.4, 0, 0.32, 0.29, 0.075, skin, false); }); // 建立肩肘腕三段式膠囊手臂
		const legs = [-1, 1].map(function (side) { return createLimb(group, side * 0.12, 0.84, 0, 0.35, 0.35, 0.09, pants, true); }); // 建立髖膝踝三段式膠囊腿部
		if (seated) { arms.forEach(function (arm) { arm.root.rotation.x = -0.62; arm.joint.rotation.x = -0.48; }); legs.forEach(function (leg) { leg.root.rotation.x = -0.58; leg.joint.rotation.x = 1.15; }); } // 讓騎士手臂前伸並彎腿踩踏
		const pet = settings.pet ? createHusky(group, skin) : null; // 依玩家設定建立哈士奇寵物與牽繩
		const character = { group: group, head: head, arms: arms, legs: legs, pet: pet, settings: settings, seated: seated }; // 保存角色骨架與外觀狀態
		return character; // 回傳可動畫角色
	} // 結束角色模型建立函式
	function animateCharacter(character, time, walking) { // 以前後擺動動畫驅動角色關節
		const stride = Math.sin(time * 8); // 計算步行或踩踏的往復週期
		character.arms.forEach(function (arm, index) { const side = index === 0 ? 1 : -1; arm.root.rotation.x = character.seated ? -0.62 : walking ? stride * 0.42 * side : 0; arm.joint.rotation.x = character.seated ? -0.48 : walking ? Math.max(0, stride * side) * 0.2 : 0; }); // 前後擺動肩肘關節
		character.legs.forEach(function (leg, index) { const side = index === 0 ? 1 : -1; leg.root.rotation.x = character.seated ? -0.58 + stride * 0.3 * side : walking ? -stride * 0.42 * side : 0; leg.joint.rotation.x = character.seated ? 1.15 + Math.sin(time * 8 + index * Math.PI) * 0.25 : walking ? Math.max(0, stride * side) * 0.48 : 0; }); // 前後擺動髖膝關節
		if (character.pet && character.pet.userData.legs) character.pet.userData.legs.forEach(function (leg, index) { leg.root.rotation.x = walking ? Math.sin(time * 9 + index * Math.PI) * 0.3 : 0; leg.joint.rotation.x = walking ? Math.max(0, Math.sin(time * 9 + index * Math.PI)) * 0.2 : 0; }); // 讓哈士奇四肢跟隨玩家步伐
	} // 結束角色關節動畫
	function createNameSprite(name) { // 建立浮在玩家頭頂的暱稱標籤
		const canvas = document.createElement("canvas"); // 建立暱稱離屏畫布
		canvas.width = 512; // 設定暱稱貼圖寬度
		canvas.height = 112; // 設定暱稱貼圖高度
		const context = canvas.getContext("2d"); // 取得暱稱繪圖環境
		context.fillStyle = "rgba(255,255,255,0.88)"; // 設定白色半透明標籤底色
		context.beginPath(); // 開始繪製圓角標籤
		context.roundRect(16, 12, 480, 88, 30); // 繪製玩家暱稱圓角底板
		context.fill(); // 填滿暱稱底板
		context.font = "600 44px 'Noto Sans TC', sans-serif"; // 設定繁體中文標籤字型
		context.textAlign = "center"; // 將暱稱水平置中
		context.textBaseline = "middle"; // 將暱稱垂直置中
		context.fillStyle = "#24434a"; // 設定深青色暱稱文字
		context.fillText(name || "小島旅人", 256, 57, 450); // 將玩家暱稱繪製在標籤上
		const texture = new THREE.CanvasTexture(canvas); // 將暱稱畫布轉為貼圖
		texture.encoding = THREE.sRGBEncoding; // 設定暱稱貼圖色彩空間
		const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false })); // 建立面向攝影機的暱稱精靈
		sprite.scale.set(1.85, 0.4, 1); // 設定暱稱標籤顯示尺寸
		sprite.position.y = 2.27; // 將暱稱放在角色頭頂上方
		sprite.renderOrder = 10; // 讓暱稱標籤顯示於場景物件上層
		return sprite; // 回傳暱稱標籤精靈
	} // 結束玩家暱稱標籤建立函式
	function disposeCharacter(group) { // 釋放替換角色時使用的幾何材質與暱稱貼圖
		const geometries = new Set(); // 建立待釋放幾何集合避免重複釋放
		const materials = new Set(); // 建立待釋放材質集合避免重複釋放
		group.traverse(function (object) { // 逐一巡訪角色群組內的所有網格
			if (object.geometry) geometries.add(object.geometry); // 記錄網格幾何供稍後釋放
			(Array.isArray(object.material) ? object.material : [object.material]).forEach(function (surface) { if (surface) materials.add(surface); }); // 記錄單一或多重材質
		}); // 結束角色物件巡訪
		geometries.forEach(function (geometry) { geometry.dispose(); }); // 釋放所有角色幾何
		materials.forEach(function (surface) { if (surface.map) surface.map.dispose(); surface.dispose(); }); // 釋放角色材質與文字或服裝貼圖
	} // 結束角色資源釋放函式
	function createWalker(scene) { // 建立沿橋往返行走的低多邊形路人
		const character = createCharacter({ nickname: "散步旅人", shirtColor: "#e34f65", hairColor: "#43291f", hairStyle: "curls", clothingStyle: "sleeveless", backpack: true }); // 建立穿無袖背包裝的球頭膠囊行人
		scene.add(character.group); // 將完整行人角色加入場景
		return { group: character.group, character: character }; // 回傳移動群組與動畫骨架
	} // 結束行人建立函式
	function addCylinderBetween(parent, start, end, radius, surface) { // 建立連接任意兩點的圓柱桿件
		const first = new THREE.Vector3(start.x, start.y, start.z); // 建立圓柱桿件起點向量
		const second = new THREE.Vector3(end.x, end.y, end.z); // 建立圓柱桿件終點向量
		const direction = new THREE.Vector3().subVectors(second, first); // 計算圓柱桿件方向與長度
		const rod = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), 7), surface); // 建立指定長度的圓柱桿件
		rod.position.copy(first).add(second).multiplyScalar(0.5); // 將圓柱桿件移至兩端點中間
		rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()); // 將圓柱方向對準兩個端點
		rod.castShadow = true; // 讓圓柱桿件投下陰影
		parent.add(rod); // 將圓柱桿件加入腳踏車群組
		return rod; // 回傳建立完成的桿件
	} // 結束兩點圓柱建立函式
	function createCyclist(scene) { // 建立沿橋往返騎乘的腳踏車與騎士
		const group = new THREE.Group(); // 建立腳踏車與騎士的根物件
		const tire = material("#303d42", 0.8); // 建立深灰色橡膠輪胎材質
		const frame = material("#347d87", 0.55); // 建立藍綠色金屬車架材質
		const wheelGeometry = new THREE.TorusGeometry(0.43, 0.055, 6, 14); // 建立低多邊形腳踏車輪圈幾何
		const wheels = []; // 保存車輪物件以供旋轉動畫使用
		[-0.67, 0.67].forEach(function (x) { // 建立腳踏車前後兩個輪子
			const wheel = addMesh(group, wheelGeometry, tire, { x: x, y: 0.47, z: 0 }); // 建立一個低多邊形輪胎
			wheel.rotation.y = Math.PI / 2; // 將輪胎平面轉向腳踏車側面
			wheels.push(wheel); // 記錄輪子以供移動動畫使用
		}); // 結束腳踏車車輪建立
		addCylinderBetween(group, { x: -0.67, y: 0.47, z: 0 }, { x: -0.12, y: 0.47, z: 0 }, 0.035, frame); // 建立車架下方水平桿
		addCylinderBetween(group, { x: -0.67, y: 0.47, z: 0 }, { x: -0.28, y: 0.82, z: 0 }, 0.035, frame); // 建立車架後上斜桿
		addCylinderBetween(group, { x: -0.28, y: 0.82, z: 0 }, { x: 0.67, y: 0.47, z: 0 }, 0.035, frame); // 建立車架前上斜桿
		addCylinderBetween(group, { x: -0.12, y: 0.47, z: 0 }, { x: 0.67, y: 0.47, z: 0 }, 0.035, frame); // 建立車架下方連桿
		addCylinderBetween(group, { x: -0.28, y: 0.82, z: 0 }, { x: -0.35, y: 0.98, z: 0 }, 0.04, frame); // 建立車座支架
		addCylinderBetween(group, { x: -0.52, y: 0.98, z: 0 }, { x: -0.18, y: 0.98, z: 0 }, 0.06, material("#75523b")); // 建立棕色腳踏車座墊
		addCylinderBetween(group, { x: 0.55, y: 0.47, z: 0 }, { x: 0.7, y: 1.02, z: 0 }, 0.035, material("#9faeaa")); // 建立腳踏車前叉與把手立桿
		addCylinderBetween(group, { x: 0.51, y: 1.02, z: 0 }, { x: 0.9, y: 1.02, z: 0 }, 0.035, material("#9faeaa")); // 建立腳踏車水平把手
		const rider = createCharacter({ nickname: "單車旅人", shirtColor: "#e3a940", hairColor: "#50372b", hairStyle: "ponytail", clothingStyle: "sleeveless", hat: true, seated: true }); // 建立前傾坐姿膠囊騎士
		rider.group.position.set(-0.1, 0.12, 0); // 將騎士放在腳踏車座墊上方
		rider.group.rotation.y = Math.PI / 2; // 讓騎士朝向腳踏車前進方向
		group.add(rider.group); // 將完整關節騎士放上腳踏車
		scene.add(group); // 將腳踏車與騎士加入場景
		return { group: group, wheels: wheels, character: rider }; // 回傳騎乘角色、骨架與車輪模型
	} // 結束腳踏車與騎士建立函式
	function remoteCharacterSettings(look) { // 依伺服器角色編號挑選每位遠端旅人的預設外觀
		const palettes = [ // 整理七種遠端角色的服裝與髮型配色
			{ nickname: "", shirtColor: "#158c91", hairColor: "#382820", hairStyle: "long", clothingStyle: "dress" },
			{ nickname: "", shirtColor: "#e34f65", hairColor: "#43291f", hairStyle: "curls", clothingStyle: "sleeveless", backpack: true },
			{ nickname: "", shirtColor: "#e3a940", hairColor: "#50372b", hairStyle: "ponytail", clothingStyle: "sleeveless", hat: true },
			{ nickname: "", shirtColor: "#7d5ba6", hairColor: "#241a12", hairStyle: "bob", clothingStyle: "dress" },
			{ nickname: "", shirtColor: "#2f9e44", hairColor: "#5c4023", hairStyle: "long", clothingStyle: "casual" },
			{ nickname: "", shirtColor: "#f08c00", hairColor: "#111111", hairStyle: "curls", clothingStyle: "swimwear" },
			{ nickname: "", shirtColor: "#1864ab", hairColor: "#87402a", hairStyle: "ponytail", clothingStyle: "casual", backpack: true },
			{ nickname: "", shirtColor: "#c2255c", hairColor: "#2b1b12", hairStyle: "bob", clothingStyle: "sleeveless", pet: true }
		]; // 結束遠端角色配色清單
		return palettes[Math.abs(Number(look) || 0) % palettes.length]; // 依角色編號循環套用外觀
	} // 結束遠端角色外觀選擇
	function createPlayer(scene, settings) { // 建立可由玩家設定外觀的主要角色
		const character = createCharacter(settings); // 依表單設定建立膠囊關節角色
		character.group.position.set(ISLANDS[2].x, PLATFORM_TOP, ISLANDS[2].z); // 將玩家放在南側平台中央
		character.group.add(createNameSprite(settings.nickname)); // 在玩家頭頂顯示暱稱標籤
		scene.add(character.group); // 將玩家角色加入 3D 場景
		return { character: character, group: character.group, route: [], moving: false }; // 回傳玩家骨架、位置與路徑狀態
	} // 結束玩家角色建立函式
	function createStamps(scene, bridges) { // 建立散布於平台和橋面的五個集章地點
		const definitions = [ // 整理集章編號、名稱、位置與地點說明
			{ id: 1, name: "松風樹蔭", description: "在落羽松下歇一會，聽水面吹來的風。", question: "Mia usually _____ her homework after dinner.", options: ["do", "does", "doing", "did"], answer: 1, islandIndex: 0, x: ISLANDS[0].x, z: ISLANDS[0].z }, // 設定西側平台集章點與一般現在式題目
			{ id: 2, name: "晴光花園", description: "沿著花園步道散步，看看色彩繽紛的樹梢。", question: "The opposite of 'expensive' is _____.", options: ["cheap", "crowded", "careful", "popular"], answer: 0, islandIndex: 1, x: ISLANDS[1].x, z: ISLANDS[1].z }, // 設定東側平台集章點與反義字題目
			{ id: 3, name: "水岸觀景台", description: "在水岸眺望三座浮島與來往的旅人。", question: "There _____ some apples in the basket.", options: ["is", "am", "are", "be"], answer: 2, islandIndex: 2, x: ISLANDS[2].x, z: ISLANDS[2].z + 2.5 }, // 設定南側平台集章點與 there be 題目
			{ id: 4, name: "金色連橋", description: "走過金色欄杆橋，欣賞水面上的倒影。", question: "Which sentence is correct?", options: ["He don't play tennis.", "He doesn't plays tennis.", "He doesn't play tennis.", "He isn't play tennis."], answer: 2, bridge: bridges[0], x: bridges[0].center.x, z: bridges[0].center.z }, // 設定西東平台間橋梁集章點與助動詞題目
			{ id: 5, name: "林間木橋", description: "沿著木橋前行，看看落羽松的季節變化。", question: "If it rains tomorrow, we _____ at home.", options: ["stay", "stayed", "will stay", "staying"], answer: 2, bridge: bridges[1], x: bridges[1].center.x, z: bridges[1].center.z } // 設定東南平台間橋梁集章點與條件句題目
		]; // 結束五個集章地點資料
		return definitions.map(function (definition) { // 逐一建立地面印章環和資料模型
			const y = PLATFORM_TOP + (definition.bridge ? 0.13 : 0.035); // 依平台或橋面高度放置印章環
			const ringMaterial = new THREE.MeshBasicMaterial({ color: "#f28a36", side: THREE.DoubleSide }); // 建立未完成時的橘色印章材質
			const ring = new THREE.Mesh(new THREE.RingGeometry(0.43, 0.57, 32), ringMaterial); // 建立待答題時的空心橘色地面圓環
			ring.position.set(definition.x, y, definition.z); // 將圓環放在指定集章座標
			ring.rotation.x = -Math.PI / 2; // 將圓環轉為水平地面方向
			ring.renderOrder = 2; // 讓圓環顯示在地面表面之上
			scene.add(ring); // 將橘色集章圓環加入場景
			return Object.assign({}, definition, { position: new THREE.Vector3(definition.x, y, definition.z), labelPosition: new THREE.Vector3(definition.x, y + 1.35, definition.z), ring: ring, complete: false, lastAnswerCorrect: null }); // 回傳題目、位置、標籤與作答狀態
		}); // 結束五個集章模型建立
	} // 結束集章地點建立函式
	function create(container) { // 建立平台、橋梁、景物與移動角色
		const scene = new THREE.Scene(); // 建立 Three.js 主場景
		scene.background = new THREE.Color("#42b8d2"); // 設定更濃郁的晴日藍青色遠景
		scene.fog = new THREE.Fog("#42b8d2", 90, 180); // 加入高飽和藍青色遠方霧氣
		const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 220); // 建立透視攝影機
		const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); // 建立抗鋸齒 Three.js 畫布
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); // 限制像素比例以平衡畫質與效能
		renderer.setSize(window.innerWidth, window.innerHeight); // 設定 3D 畫布初始尺寸
		renderer.shadowMap.enabled = true; // 啟用場景陰影
		renderer.shadowMap.type = THREE.PCFSoftShadowMap; // 使用柔和陰影邊緣
		renderer.outputEncoding = THREE.sRGBEncoding; // 使用 sRGB 色彩輸出
		renderer.toneMapping = THREE.ACESFilmicToneMapping; // 套用自然柔和的色調映射
		renderer.toneMappingExposure = 0.84; // 降低過亮曝光以保留高飽和彩色材質
		renderer.domElement.className = "three-canvas"; // 標記 Three.js 畫布樣式
		renderer.domElement.setAttribute("aria-label", "淡藍水面上的三座方形浮島公園"); // 提供 3D 畫布無障礙說明
		container.appendChild(renderer.domElement); // 將 3D 畫布放入指定頁面容器
		const hemisphere = new THREE.HemisphereLight("#ffffff", "#23644f", 0.5); // 建立較低亮度的飽和冷暖環境光
		scene.add(hemisphere); // 將半球環境光加入場景
		const sunlight = new THREE.DirectionalLight("#fff0c8", 1.45); // 降低直射亮度以保留物件色彩
		sunlight.position.set(-14, 28, 18); // 將陽光放在場景右上方
		sunlight.castShadow = true; // 啟用陽光投影
		sunlight.shadow.mapSize.set(2048, 2048); // 提高陰影貼圖解析度
		sunlight.shadow.camera.left = -34; // 設定陰影相機左側範圍
		sunlight.shadow.camera.right = 34; // 設定陰影相機右側範圍
		sunlight.shadow.camera.top = 34; // 設定陰影相機上方範圍
		sunlight.shadow.camera.bottom = -34; // 設定陰影相機下方範圍
		sunlight.shadow.bias = -0.0003; // 減少物件表面的陰影瑕疵
		sunlight.shadow.radius = 5; // 柔化方向光陰影邊緣
		scene.add(sunlight); // 將陽光加入場景
		const moonlight = new THREE.DirectionalLight("#8db8ff", 0); // 建立夜間補光並於日間關閉
		moonlight.position.set(12, 18, -14); // 將月光放在場景側上方
		scene.add(moonlight); // 將月光加入場景
		const waterMaterial = new THREE.MeshStandardMaterial({ color: "#006b8b", emissive: "#003d57", emissiveIntensity: 0.08, roughness: 0.32 }); // 建立深湛高飽和藍綠水面
		const water = addMesh(scene, new THREE.PlaneGeometry(220, 220), waterMaterial, { x: 0, y: -0.48, z: 0 }, false); // 建立大範圍淡藍色水面
		water.rotation.x = -Math.PI / 2; // 將水面轉為水平方向
		water.receiveShadow = true; // 讓水面接收平台陰影
		const stripeTexture = createStripeTexture(); // 建立平台黃黑斜條紋貼圖
		const bridges = CONNECTIONS.map(function (pair) { const bridge = bridgeLayout(ISLANDS[pair[0]], ISLANDS[pair[1]]); bridge.a = pair[0]; bridge.b = pair[1]; return bridge; }); // 預先計算橋梁路徑與兩端平台編號
		const walkableSurfaces = []; // 保存玩家可點擊行走的平台與橋面
		const raycaster = new THREE.Raycaster(); // 建立滑鼠點擊平台時使用的場景射線
		const pointerPosition = new THREE.Vector2(); // 保存轉換後的畫布滑鼠座標
		const obstacles = []; // 保存平台樹木位置以便配置其他景物
		const lampFixtures = []; // 保存各平台路燈以供夜間切換
		ISLANDS.forEach(function (center, index) { // 逐一建立三座方形浮島
			addPlatform(scene, center, index, stripeTexture, walkableSurfaces); // 建立黃黑斜紋方形浮島
			addTreeSet(scene, center, index === 1, obstacles); // 在每座平台種植常綠或秋色落羽松
			addBench(scene, center.x, center.z - 1.9, obstacles); // 在每座平台放置長椅並阻止穿越
			lampFixtures.push(addLamp(scene, center.x + 3.2, center.z - 1.7, obstacles)); // 在每座平台放置可碰撞且可切換亮度的路燈
		}); // 結束三座平台景物配置
		bridges.forEach(function (bridge) { addBridge(scene, bridge, walkableSurfaces, obstacles); }); // 建立平台間黃色欄杆並加入碰撞資料
		const walker = createWalker(scene); // 建立在橋上往返行走的路人
		const cyclist = createCyclist(scene); // 建立在橋上往返騎乘的路人
		const playerSettings = { nickname: "小島旅人", shirtColor: "#158c91", hairColor: "#382820", hairStyle: "long", clothingStyle: "dress", hat: false, backpack: false, pet: false }; // 設定玩家角色初始外觀
		let player = createPlayer(scene, playerSettings); // 建立玩家可自訂的主要角色
		const stamps = createStamps(scene, bridges); // 建立三座平台與兩座橋上的五個集章地點
		let lastStamped = null; // 保存最近完成的集章地點說明
		let activeStamp = null; // 保存目前等待作答或顯示答題結果的集章
		const remotePlayers = new Map(); // 保存其他旅人的遠端角色模型與同步狀態
		function syncRemotePlayers(list) { // 依多人伺服器名冊同步畫面上的其他旅人
		const seen = new Set(); // 記錄這次仍在线的遠端玩家編號
		(list || []).forEach(function (info) { // 逐一處理伺服器送來的每個玩家
			if (info.me) return; // 略過自己的帳號避免畫出雙重角色
			seen.add(info.id); // 標記此玩家仍在房間内
			let remote = remotePlayers.get(info.id); // 取得既有的遠端角色模型
			if (!remote) { // 第一次看到的旅人需要建立角色
				const settings = Object.assign(remoteCharacterSettings(info.look), { nickname: info.name || "旅人" }); // 依角色編號與暱稱建立外觀
				const character = createCharacter(settings); // 建立膠囊關節角色模型
				character.group.position.set(Number(info.x) || 0, PLATFORM_TOP, Number(info.z) || 0); // 放在伺服器回報的位置
				character.group.add(createNameSprite(settings.nickname)); // 在遠端旅人頭頂顯示暱稱標籤
				scene.add(character.group); // 將遠端旅人加入 3D 場景
				remote = { character: character, group: character.group, targetX: character.group.position.x, targetZ: character.group.position.z, targetR: 0, lastSeen: elapsed }; // 保存模型與插值目標
				remotePlayers.set(info.id, remote); // 記錄到遠端玩家清單
			} // 結束遠端角色建立
			remote.targetX = Number(info.x) || 0; // 更新旅人目標水平座標供平滑插值
			remote.targetZ = Number(info.z) || 0; // 更新旅人目標深度座標供平滑插值
			remote.targetR = Number(info.r) || 0; // 更新旅人目標面向角度供平滑插值
			remote.lastSeen = elapsed; // 記錄最後收到此旅人訊息的場景時間
		}); // 結束遠端玩家更新
		Array.from(remotePlayers.keys()).forEach(function (id) { // 檢查已離線的旅人
			if (seen.has(id)) return; // 仍在房間内的旅人保留模型
			const remote = remotePlayers.get(id); // 取得要移除的遠端角色
			scene.remove(remote.group); // 從場景移除離線旅人模型
			disposeCharacter(remote.group); // 釋放離線旅人的模型資源
			remotePlayers.delete(id); // 從遠端玩家清單移除
		}); // 結束離線旅人清理
	} // 結束遠端玩家同步
		function updateRemotePlayers(delta) { // 每影格平滑移動遠端旅人並播放步行動畫
		remotePlayers.forEach(function (remote) { // 逐一更新每個遠端旅人
			const group = remote.group; // 取得旅人模型根群組
			const dx = remote.targetX - group.position.x; // 計算與目標的水平距離
			const dz = remote.targetZ - group.position.z; // 計算與目標的深度距離
			const distance = Math.hypot(dx, dz); // 計算總位移距離
			if (distance > 0.005) { // 位移明顯時才移動並播放步行動畫
				const step = Math.min(distance, Math.max(distance * Math.min(delta * 8, 1), delta * 4)); // 以比例加底速平順追上目標位置
				group.position.x += dx * (step / distance); // 沿水平方向前進一段
				group.position.z += dz * (step / distance); // 沿深度方向前進一段
				group.rotation.y = Math.atan2(dx, dz); // 面向移動方向
				group.position.y = surfaceHeightAt(group.position.x, group.position.z); // 贴合平台或橋面高度
				animateCharacter(remote.character, elapsed, true); // 擺動旅人手腳關節
			} else { // 已到達目標位置時
				if (Math.abs(remote.targetR - group.rotation.y) > 0.02) group.rotation.y = remote.targetR; // 套用伺服器回報的面向
				animateCharacter(remote.character, elapsed, false); // 復原站立姿勢
			} // 結束到達判斷
		}); // 結束遠端旅人更新
	} // 結束遠端旅人影格更新
		const target = new THREE.Vector3(0, 0.5, -2); // 設定相機注視三座平台的中心
		const desiredCameraTarget = new THREE.Vector3(); // 保存攝影機平滑跟隨的目標位置
		let azimuth = 0.72; // 設定右上方攝影機的初始水平角度
		let elevation = THREE.MathUtils.degToRad(43); // 設定攝影機初始斜俯視角度
		const minElevation = THREE.MathUtils.degToRad(15); // 設定攝影機最小俯視角度
		const maxElevation = THREE.MathUtils.degToRad(50); // 設定攝影機最大俯視角度
		let viewSize = 1; // 設定初始視野縮放比例
		let elapsed = 0; // 記錄場景動畫累積時間
		let dragging = false; // 記錄目前是否按住左鍵拖曳攝影機
		let lastPointerX = 0; // 記錄前一影格的滑鼠水平位置
		let lastPointerY = 0; // 記錄前一影格的滑鼠垂直位置
		let pointerDownX = 0; // 記錄滑鼠左鍵按下時的水平位置
		let pointerDownY = 0; // 記錄滑鼠左鍵按下時的垂直位置
		let pointerMoved = false; // 記錄本次按鍵是否已成為攝影機拖曳
		let nightMode = false; // 記錄目前是否啟用夜間場景
		function setNightMode(enabled) { // 切換場景天空、水面、光源與路燈狀態
			nightMode = Boolean(enabled); // 將傳入狀態整理為布林值
			const skyColor = nightMode ? "#07152d" : "#42b8d2"; // 選擇深藍夜空或高飽和晴日天空
			scene.background.set(skyColor); // 更新場景背景色
			scene.fog.color.set(skyColor); // 同步更新遠景霧氣顏色
			hemisphere.color.set(nightMode ? "#6179b7" : "#ffffff"); // 調整天空環境光冷暖色
			hemisphere.groundColor.set(nightMode ? "#172b4d" : "#23644f"); // 調整地面環境反射色
			hemisphere.intensity = nightMode ? 0.24 : 0.5; // 降低環境亮度以避免日景褪色
			sunlight.color.set(nightMode ? "#536c9c" : "#fff0c8"); // 將日光轉為夜間冷色或日間暖色
			sunlight.intensity = nightMode ? 0.12 : 1.45; // 切換方向光亮度
			moonlight.intensity = nightMode ? 0.62 : 0; // 僅在夜間啟用柔和月光
			renderer.toneMappingExposure = nightMode ? 0.58 : 0.84; // 切換夜景或高飽和日景的畫面曝光
			waterMaterial.color.set(nightMode ? "#10395f" : "#006b8b"); // 切換深藍夜海或深湛藍綠日間水面
			waterMaterial.emissive.set(nightMode ? "#092a4e" : "#003d57"); // 調整夜海自發光色彩
			waterMaterial.emissiveIntensity = nightMode ? 0.22 : 0.08; // 維持夜間水面細節可見
			lampFixtures.forEach(function (fixture) { // 逐一更新平台路燈狀態
				fixture.light.intensity = nightMode ? 3.0 : 0.35; // 夜間提高路燈照明亮度
				fixture.glow.emissiveIntensity = nightMode ? 2.4 : 0.35; // 夜間提高燈罩發光強度
			}); // 結束平台路燈亮度更新
		} // 結束日夜場景切換
		function updateCamera() { // 依視口與縮放比例更新透視攝影機
			const halfVerticalFov = THREE.MathUtils.degToRad(camera.fov / 2); // 計算垂直視野半角
			const halfHorizontalFov = Math.atan(Math.tan(halfVerticalFov) * camera.aspect); // 依畫面比例計算水平視野半角
			const projectedWidth = 27 * Math.abs(Math.cos(azimuth)) + 25 * Math.abs(Math.sin(azimuth)); // 計算任意水平方位下的平台投影總寬度
			const fitWidth = projectedWidth / (2 * Math.tan(halfHorizontalFov)); // 計算水平完整取景所需距離
			const fitHeight = 32 / (2 * Math.tan(halfVerticalFov)); // 計算垂直完整取景所需距離
			const distance = Math.max(39, fitWidth, fitHeight) * viewSize; // 取足以容納場景的距離並套用 viewSize
			const horizontalDistance = distance * Math.cos(elevation); // 計算攝影機水平偏移距離
			camera.position.set(target.x + horizontalDistance * Math.sin(azimuth), target.y + distance * Math.sin(elevation), target.z + horizontalDistance * Math.cos(azimuth)); // 將攝影機放到右上斜俯視位置
			camera.lookAt(target); // 讓攝影機對準浮島群中心
			camera.updateProjectionMatrix(); // 更新透視投影矩陣
		} // 結束透視攝影機更新
		function updateCameraFollow(delta) { // 使用指數平滑讓攝影機跟隨玩家角色
			desiredCameraTarget.set(player.group.position.x * 0.32, 0.5, player.group.position.z * 0.32 - 1.36); // 以地圖中心為主並偏向玩家移動方向
			const smoothing = 1 - Math.exp(-4.5 * delta); // 計算與影格率無關的攝影機平滑係數
			target.lerp(desiredCameraTarget, smoothing); // 平順移動攝影機注視目標
			updateCamera(); // 依新目標更新斜俯視攝影機位置
		} // 結束攝影機平滑跟隨
		function onPointerDown(event) { // 按下滑鼠左鍵時開始旋轉攝影機
			if (event.button !== 0) return; // 忽略非左鍵的滑鼠按下事件
			dragging = true; // 開始攝影機拖曳狀態
			pointerMoved = false; // 重設本次按壓的拖曳判斷
			pointerDownX = event.clientX; // 記錄滑鼠按下時的水平位置
			pointerDownY = event.clientY; // 記錄滑鼠按下時的垂直位置
			lastPointerX = event.clientX; // 記錄拖曳起始水平位置
			lastPointerY = event.clientY; // 記錄拖曳起始垂直位置
			renderer.domElement.classList.add("is-dragging"); // 顯示攝影機正在旋轉的游標
			renderer.domElement.setPointerCapture(event.pointerId); // 持續接收畫布外的拖曳事件
			event.preventDefault(); // 避免拖曳時選取頁面文字
		} // 結束左鍵按下事件
		function onPointerMove(event) { // 依滑鼠拖曳位移旋轉透視攝影機
			if (!dragging) return; // 未按住左鍵時不改變攝影機角度
			if (Math.hypot(event.clientX - pointerDownX, event.clientY - pointerDownY) > 5) pointerMoved = true; // 超過點擊容差時判定為攝影機拖曳
			const deltaX = event.clientX - lastPointerX; // 計算滑鼠水平拖曳距離
			const deltaY = event.clientY - lastPointerY; // 計算滑鼠垂直拖曳距離
			azimuth -= deltaX * 0.006; // 依左右拖曳改變攝影機水平方位
			elevation = THREE.MathUtils.clamp(elevation - deltaY * 0.006, minElevation, maxElevation); // 依上下拖曳調整 15 至 50 度俯仰
			lastPointerX = event.clientX; // 更新目前滑鼠水平位置
			lastPointerY = event.clientY; // 更新目前滑鼠垂直位置
			updateCamera(); // 套用新的攝影機水平與垂直角度
		} // 結束攝影機拖曳旋轉
		function onPointerUp(event) { // 放開左鍵或取消拖曳時結束旋轉
			if (!dragging) return; // 略過沒有進行中的拖曳
			if (event.type === "pointerup" && !pointerMoved) setPlayerDestination(event); // 未拖曳時將點擊位置設為玩家目的地
			dragging = false; // 結束攝影機拖曳狀態
			renderer.domElement.classList.remove("is-dragging"); // 還原一般滑鼠游標
			if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId); // 釋放滑鼠事件捕捉
		} // 結束攝影機拖曳
		function onWheel(event) { // 以滑鼠滾輪縮放場景
			viewSize = THREE.MathUtils.clamp(viewSize + event.deltaY * 0.001, 0.65, 1.8); // 限制視野縮放比例
			updateCamera(); // 將新的 viewSize 套用到攝影機
			event.preventDefault(); // 阻止網頁隨滾輪上下捲動
		} // 結束場景滾輪縮放
		renderer.domElement.addEventListener("pointerdown", onPointerDown); // 註冊畫布左鍵攝影機旋轉事件
		renderer.domElement.addEventListener("pointermove", onPointerMove); // 註冊滑鼠移動更新攝影機角度
		renderer.domElement.addEventListener("pointerup", onPointerUp); // 註冊放開滑鼠結束旋轉事件
		renderer.domElement.addEventListener("pointercancel", onPointerUp); // 註冊取消拖曳時還原攝影機狀態
		renderer.domElement.addEventListener("wheel", onWheel, { passive: false }); // 註冊透視畫布的滾輪縮放事件
		function updateMover(mover, bridge, time, duration, phaseOffset, isWalker) { // 更新行人或騎士在橋上的往返位置
			const cycle = ((time / duration + phaseOffset) % 1 + 1) % 1; // 計算目前往返動畫週期
			const progress = cycle < 0.5 ? cycle * 2 : (1 - cycle) * 2; // 讓角色在橋梁兩端之間折返
			const direction = cycle < 0.5 ? 1 : -1; // 判斷目前移動方向
			const x = bridge.start.x + (bridge.end.x - bridge.start.x) * progress; // 插值計算角色水平位置
			const z = bridge.start.z + (bridge.end.z - bridge.start.z) * progress; // 插值計算角色深度位置
			const dx = (bridge.end.x - bridge.start.x) * direction; // 計算角色行進方向的水平分量
			const dz = (bridge.end.z - bridge.start.z) * direction; // 計算角色行進方向的深度分量
			mover.group.position.set(x, PLATFORM_TOP + (isWalker ? Math.abs(Math.sin(time * 8)) * 0.035 : 0), z); // 更新角色位置並加入輕微步行起伏
			mover.group.rotation.y = isWalker ? Math.atan2(dx, dz) : Math.atan2(-dz, dx); // 讓行人或腳踏車朝向行進方向
			animateCharacter(mover.character, time, isWalker); // 擺動路人或騎士的膠囊四肢關節
			if (!isWalker) mover.wheels.forEach(function (wheel) { wheel.rotation.z += 0.12 * direction; }); // 讓腳踏車輪隨行進方向轉動
		} // 結束行人與騎士位置更新
		function getIslandAt(x, z) { // 依世界座標判斷目前所在的平台
			return ISLANDS.findIndex(function (center) { return Math.abs(x - center.x) <= PLATFORM_HALF && Math.abs(z - center.z) <= PLATFORM_HALF; }); // 回傳包含指定座標的平台編號
		} // 結束平台位置判斷
		function isInsideBridge(x, z, bridge) { // 判斷座標是否落在指定橋面的可行走區
			const offsetX = x - bridge.center.x; // 計算座標相對橋中心的水平位移
			const offsetZ = z - bridge.center.z; // 計算座標相對橋中心的深度位移
			const along = offsetX * bridge.direction.x + offsetZ * bridge.direction.z; // 投影至橋面長度方向
			const across = Math.abs(offsetX * -bridge.direction.z + offsetZ * bridge.direction.x); // 計算到橋面中心線的橫向距離
			return Math.abs(along) <= bridge.length / 2 + 0.25 && across <= BRIDGE_WIDTH / 2 - PLAYER_COLLISION_RADIUS; // 預留玩家寬度並阻止走出橋面
		} // 結束橋面可行走範圍判斷
		function isWalkablePosition(x, z) { // 判斷玩家中心是否站在平台或橋面
			const onIsland = ISLANDS.some(function (center) { return Math.abs(x - center.x) <= PLATFORM_HALF - PLAYER_COLLISION_RADIUS && Math.abs(z - center.z) <= PLATFORM_HALF - PLAYER_COLLISION_RADIUS; }); // 檢查三座平台內的安全走道
			return onIsland || bridges.some(function (bridge) { return isInsideBridge(x, z, bridge); }); // 只允許站在平台或黃色欄杆橋上
		} // 結束平台與橋面通行判斷
		function canOccupyPosition(x, z) { // 判斷新位置可通行且沒有碰到場景物件
			if (!isWalkablePosition(x, z)) return false; // 阻止角色離開平台和橋面
			return obstacles.every(function (obstacle) { const dx = x - obstacle.x; const dz = z - obstacle.z; const clearance = obstacle.radius + PLAYER_COLLISION_RADIUS; return dx * dx + dz * dz >= clearance * clearance; }); // 以圓形碰撞體避開樹木與設施
		} // 結束玩家位置碰撞判斷
		function movePlayerWithSlide(dx, dz) { // 移動玩家並沿樹木或設施邊緣滑行
			const startX = player.group.position.x; // 保存移動前的水平座標
			const startZ = player.group.position.z; // 保存移動前的深度座標
			let targetX = startX + dx; // 計算水平移動目標
			let targetZ = startZ + dz; // 計算深度移動目標
			if (!canOccupyPosition(targetX, targetZ)) { // 完整移動受阻時嘗試沿單一軸滑行
				let tangentX = dx; // 初始化沿障礙表面滑動的水平分量
				let tangentZ = dz; // 初始化沿障礙表面滑動的深度分量
				obstacles.forEach(function (obstacle) { // 逐一移除朝向圓形障礙物中心的位移
					const offsetX = startX - obstacle.x; // 計算玩家相對障礙物中心的水平方向
					const offsetZ = startZ - obstacle.z; // 計算玩家相對障礙物中心的深度方向
					const distance = Math.hypot(offsetX, offsetZ); // 計算玩家到障礙物中心距離
					const clearance = obstacle.radius + PLAYER_COLLISION_RADIUS; // 計算玩家與障礙物安全距離
					if (distance <= clearance + Math.hypot(dx, dz) && distance > 0) { // 只處理本次移動可能接觸的障礙物
						const normalX = offsetX / distance; // 建立障礙物表面的水平法線
						const normalZ = offsetZ / distance; // 建立障礙物表面的深度法線
						const inward = tangentX * normalX + tangentZ * normalZ; // 計算位移朝障礙物中心的分量
						if (inward < 0) { tangentX -= normalX * inward; tangentZ -= normalZ * inward; } // 移除內推分量並保留切線方向滑動
					} // 結束單一障礙物切線投影
				}); // 結束障礙物切線滑動計算
			if (canOccupyPosition(startX + tangentX, startZ + tangentZ)) { targetX = startX + tangentX; targetZ = startZ + tangentZ; } // 優先採用沿障礙切線滑動的安全位置
			else { // 切線路徑被平台邊界阻擋時退回單軸滑動
				const canMoveX = canOccupyPosition(targetX, startZ); // 測試僅水平移動是否可行
				const canMoveZ = canOccupyPosition(startX, targetZ); // 測試僅前後移動是否可行
				if (canMoveX && canMoveZ) { if (Math.abs(dx) >= Math.abs(dz)) targetZ = startZ; else targetX = startX; } // 兩軸可走時優先保留較大的移動分量
				else if (canMoveX) targetZ = startZ; // 只允許水平移動時沿碰撞邊緣滑動
				else if (canMoveZ) targetX = startX; // 只允許深度移動時沿碰撞邊緣滑動
				else return { x: 0, z: 0 }; // 兩軸都受阻時保持原位
			} // 結束單軸滑動備援
			} // 結束碰撞後沿邊滑動判斷
			player.group.position.x = targetX; // 套用碰撞修正後的水平座標
			player.group.position.z = targetZ; // 套用碰撞修正後的深度座標
			const movedX = targetX - startX; // 計算實際水平移動量
			const movedZ = targetZ - startZ; // 計算實際深度移動量
			return { x: movedX, z: movedZ }; // 回傳角色實際移動向量
		} // 結束沿碰撞邊緣滑動函式
		function surfaceHeightAt(x, z) { // 取得平台或橋面的角色腳底高度
			return bridges.some(function (bridge) { return isInsideBridge(x, z, bridge); }) ? PLATFORM_TOP + 0.11 : PLATFORM_TOP; // 依平台或橋面設定正確高度
		} // 結束可行走表面高度查詢
		function movePlayerByInput(horizontal, forward, delta) { // 將方向鍵依斜俯視攝影機方位轉成世界移動
			if (horizontal === 0 && forward === 0) return; // 沒有方向鍵輸入時保留目前狀態
			const inputLength = Math.hypot(horizontal, forward); // 計算輸入長度供斜向速度校正
			const normalizedHorizontal = horizontal / inputLength; // 正規化水平方向輸入
			const normalizedForward = forward / inputLength; // 正規化前後方向輸入
			const worldX = normalizedHorizontal * Math.cos(azimuth) - normalizedForward * Math.sin(azimuth); // 轉換攝影機相對水平輸入為世界 X 方向
			const worldZ = -normalizedHorizontal * Math.sin(azimuth) - normalizedForward * Math.cos(azimuth); // 轉換攝影機相對前後輸入為世界 Z 方向
			player.route = []; // 使用方向鍵時清除滑鼠點擊路線
			player.moving = false; // 停止路線導航避免方向互相干擾
			const movement = movePlayerWithSlide(worldX * 4.2 * delta, worldZ * 4.2 * delta); // 以每秒四點二單位移動並沿障礙滑動
			if (Math.abs(movement.x) + Math.abs(movement.z) < 0.0001) { animateCharacter(player.character, elapsed, false); return; } // 受阻時停止步行動畫
			player.group.position.y = surfaceHeightAt(player.group.position.x, player.group.position.z); // 讓角色腳底貼合平台或橋面
			player.group.rotation.y = Math.atan2(movement.x, movement.z); // 使角色面向實際移動方向
			animateCharacter(player.character, elapsed, true); // 擺動玩家手腳膠囊關節
		} // 結束方向鍵斜視角移動
		function findBridgeRoute(startIndex, endIndex) { // 使用廣度優先搜尋兩座平台間的橋梁路徑
			if (startIndex === endIndex) return []; // 同平台時不需要經過橋梁
			const queue = [{ island: startIndex, path: [] }]; // 建立平台路徑搜尋佇列
			const visited = new Set([startIndex]); // 記錄已搜尋的平台
			while (queue.length > 0) { // 持續搜尋直到找到目的平台
				const current = queue.shift(); // 取出目前搜尋的平台
				for (const bridge of bridges) { // 檢查每一座連接橋
					const nextIsland = bridge.a === current.island ? bridge.b : bridge.b === current.island ? bridge.a : -1; // 找出橋梁另一端的平台編號
					if (nextIsland < 0 || visited.has(nextIsland)) continue; // 略過無關或已搜尋的平台
					const nextPath = current.path.concat([{ bridge: bridge, from: current.island, to: nextIsland }]); // 加入目前橋梁形成新路徑
					if (nextIsland === endIndex) return nextPath; // 抵達目的平台時回傳最短橋梁路徑
					visited.add(nextIsland); // 記錄新平台已經搜尋
					queue.push({ island: nextIsland, path: nextPath }); // 將新平台加入待搜尋佇列
				} // 結束相鄰橋梁搜尋
			} // 結束平台圖搜尋
			return null; // 沒有連通路徑時回傳空值
		} // 結束橋梁路徑搜尋
		function endpointForIsland(bridge, islandIndex) { // 取得橋梁對應平台一端的橋口座標
			return islandIndex === bridge.a ? bridge.start : bridge.end; // 依平台編號回傳正確橋口
		} // 結束橋口座標查詢
		function routePlayerToPoint(point, destinationIsland, clickedBridge) { // 規劃玩家走到平台、橋面或集章點的路徑
			const startIsland = getIslandAt(player.group.position.x, player.group.position.z); // 判斷玩家目前所在的平台
			if (startIsland < 0) return false; // 玩家不在平台上時停止路徑規劃
			if (clickedBridge) { // 目標位於橋面時先選擇最近的橋口
				const toA = findBridgeRoute(startIsland, clickedBridge.a); // 搜尋玩家到橋梁 A 端的平台路徑
				const toB = findBridgeRoute(startIsland, clickedBridge.b); // 搜尋玩家到橋梁 B 端的平台路徑
				const startDistance = Math.hypot(player.group.position.x - clickedBridge.start.x, player.group.position.z - clickedBridge.start.z); // 計算玩家到橋梁起點的距離
				const endDistance = Math.hypot(player.group.position.x - clickedBridge.end.x, player.group.position.z - clickedBridge.end.z); // 計算玩家到橋梁終點的距離
				destinationIsland = (toA ? toA.length * 14 + startDistance : Infinity) <= (toB ? toB.length * 14 + endDistance : Infinity) ? clickedBridge.a : clickedBridge.b; // 選擇路徑較短且接近的橋口
			} // 結束橋梁目的平台判斷
			const bridgeRoute = findBridgeRoute(startIsland, destinationIsland); // 搜尋玩家到目標平台的最短橋梁路徑
			if (!bridgeRoute) return false; // 平台沒有連通路徑時不開始移動
			const route = []; // 建立玩家依序前往的三維路徑點
			bridgeRoute.forEach(function (step) { // 逐座橋加入進出橋口位置
				const departure = endpointForIsland(step.bridge, step.from); // 取得目前平台一端橋口
				const arrival = endpointForIsland(step.bridge, step.to); // 取得下一平台一端橋口
				route.push(new THREE.Vector3(departure.x, PLATFORM_TOP, departure.z)); // 將玩家引導至目前平台橋口
				route.push(new THREE.Vector3(arrival.x, PLATFORM_TOP + 0.11, arrival.z)); // 將玩家引導通過橋面至另一端
			}); // 結束所有橋梁路徑點建立
			const targetHeight = clickedBridge ? Math.max(point.y, PLATFORM_TOP + 0.11) : point.y; // 依平台或橋面設定角色落腳高度
			route.push(new THREE.Vector3(point.x, targetHeight, point.z)); // 將精確點選或集章座標加入路徑終點
			player.route = route; // 套用新的玩家移動路徑
			player.moving = route.length > 0; // 設定玩家是否正在移動
			return true; // 回報玩家路徑已成功建立
		} // 結束共用玩家路徑規劃
		function setPlayerDestination(event) { // 將玩家路徑設定為滑鼠點選的平台位置
			const bounds = renderer.domElement.getBoundingClientRect(); // 取得 Three.js 畫布範圍
			pointerPosition.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1; // 將滑鼠水平座標轉成攝影機射線座標
			pointerPosition.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1; // 將滑鼠垂直座標轉成攝影機射線座標
			raycaster.setFromCamera(pointerPosition, camera); // 依攝影機與滑鼠位置建立場景射線
			const hit = raycaster.intersectObjects(walkableSurfaces, false)[0]; // 只接受平台或橋面的點擊
			if (!hit) return; // 點到水面或場景外時不改變玩家路徑
			routePlayerToPoint(hit.point, hit.object.userData.islandIndex, hit.object.userData.bridgeLayout); // 將玩家送往點選平台或橋面位置
		} // 結束玩家點擊移動路徑建立
		function goToStamp(stampId) { // 讓玩家走向指定編號的集章點
			const stamp = stamps.find(function (item) { return item.id === stampId; }); // 依編號取得目標集章資料
			if (!stamp) return false; // 無效編號時不變更玩家路徑
			return routePlayerToPoint(stamp.position, stamp.islandIndex, stamp.bridge); // 使用共用橋梁路徑前往印章位置
		} // 結束集章標籤導航
		function updateStampArrival() { // 檢查玩家是否走進尚未完成的集章圓圈
			if (activeStamp) return; // 已有題目顯示時等玩家完成作答
			activeStamp = stamps.find(function (stamp) { return !stamp.complete && Math.hypot(player.group.position.x - stamp.position.x, player.group.position.z - stamp.position.z) <= 0.72; }) || null; // 找出角色走進的未完成印章
		} // 結束自動開啟地點題目
		function answerStamp(optionIndex) { // 驗證目前集章地點的英文選擇題答案
			if (!activeStamp || activeStamp.complete || !Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= activeStamp.options.length) return false; // 忽略未開啟題目或無效選項
			activeStamp.lastAnswer = optionIndex; // 記錄玩家最後選擇的答案索引
			activeStamp.lastAnswerCorrect = optionIndex === activeStamp.answer; // 記錄本次選擇是否答對
			if (!activeStamp.lastAnswerCorrect) return true; // 答錯時保留題目並允許再次作答
			activeStamp.complete = true; // 答對後將目前集章地點標記完成
			activeStamp.ring.geometry.dispose(); // 釋放原本空心圓環幾何
			activeStamp.ring.geometry = new THREE.CircleGeometry(0.57, 32); // 將原位置圓環改成實心圓形印章
			activeStamp.ring.material.color.set("#f28a36"); // 保持答對印章為橘色
			activeStamp.ring.material.needsUpdate = true; // 更新 Three.js 印章材質
			lastStamped = { id: activeStamp.id, name: activeStamp.name, description: activeStamp.description }; // 保存剛完成地點的說明文字
			return true; // 回報答案已完成處理
		} // 結束英文選擇題答案驗證
		function dismissStampQuestion() { // 關閉已答對題目的結果面板
			if (activeStamp && activeStamp.complete) activeStamp = null; // 僅在答對後收起目前題目
		} // 結束自動集章檢查
		function getStampMarkers() { // 計算五個集章標籤在 p5.js 畫布上的位置
			camera.updateMatrixWorld(); // 更新攝影機矩陣供三維座標投影使用
			return stamps.map(function (stamp) { // 逐一投影集章標籤和地面圓環
				const label = stamp.labelPosition.clone().project(camera); // 將白色膠囊標籤位置投影到畫面
				const ground = stamp.position.clone().project(camera); // 將地面印章環位置投影到畫面
				const x = (label.x + 1) * window.innerWidth / 2; // 換算標籤水平像素座標
				const y = (1 - label.y) * window.innerHeight / 2; // 換算標籤垂直像素座標
				return { id: stamp.id, name: stamp.name, x: x, y: y, groundX: (ground.x + 1) * window.innerWidth / 2, groundY: (1 - ground.y) * window.innerHeight / 2, complete: stamp.complete, visible: label.z >= -1 && label.z <= 1 && x >= 70 && x <= window.innerWidth - 70 && y >= 32 && y <= window.innerHeight - 24 }; // 回傳標籤位置、印章狀態與畫面可見範圍
			}); // 結束五個標籤座標投影
		} // 結束集章標籤投影
		function getStampStatus() { // 取得集章完成數量與最近地點說明
			const count = stamps.filter(function (stamp) { return stamp.complete; }).length; // 計算已完成印章數
			const progress = stamps.map(function (stamp) { return stamp.complete ? "correct" : stamp.lastAnswerCorrect === false ? "wrong" : "pending"; }); // 整理每題打勾、打叉或尚未作答狀態
			const activeQuestion = activeStamp ? { id: activeStamp.id, name: activeStamp.name, question: activeStamp.question, options: activeStamp.options, answer: activeStamp.answer, lastAnswer: activeStamp.lastAnswer, complete: activeStamp.complete, lastAnswerCorrect: activeStamp.lastAnswerCorrect } : null; // 複製題目、正解與最後選項供畫面回饋
			return { count: count, total: stamps.length, complete: count === stamps.length, progress: progress, activeQuestion: activeQuestion, lastStamped: lastStamped }; // 回傳集章進度、題目與說明
		} // 結束集章進度查詢
		function updatePlayer(delta, time) { // 依路徑更新玩家角色位置與關節動畫
			if (!player.moving || player.route.length === 0) { animateCharacter(player.character, time, false); return; } // 玩家停下時復原關節姿勢
			const destination = player.route[0]; // 取得下一個路徑目標點
			const dx = destination.x - player.group.position.x; // 計算目標水平距離
			const dy = destination.y - player.group.position.y; // 計算目標高度差
			const dz = destination.z - player.group.position.z; // 計算目標深度距離
			const distance = Math.hypot(dx, dy, dz); // 計算角色到目標點的直線距離
			if (distance < 0.09) { player.group.position.copy(destination); player.route.shift(); if (player.route.length === 0) player.moving = false; return; } // 抵達路徑節點後前往下一點
			const step = Math.min(3.0 * delta, distance); // 依每秒三個世界單位計算移動量
			const fraction = step / distance; // 計算本影格的座標插值比例
			const movement = movePlayerWithSlide(dx * fraction, dz * fraction); // 使用碰撞滑動移動並避開樹木與設施
			if (Math.abs(movement.x) + Math.abs(movement.z) < 0.0001) { player.route = []; player.moving = false; animateCharacter(player.character, time, false); return; } // 路徑受阻時停止並重設步態
			player.group.position.y += dy * fraction; // 更新玩家在橋面與平台間的高度
			player.group.rotation.y = Math.atan2(movement.x, movement.z); // 讓玩家面朝碰撞修正後的移動方向
			animateCharacter(player.character, time, true); // 擺動玩家手腳膠囊關節
		} // 結束玩家路徑與動畫更新
		function setPlayerSettings(settings) { // 套用暱稱、顏色、服裝、髮型與配件設定
			const position = player.group.position.clone(); // 保存玩家目前世界座標
			const rotation = player.group.rotation.y; // 保存玩家目前朝向
			const route = player.route.slice(); // 保存角色目前的行走路徑
			scene.remove(player.group); // 從場景移除舊外觀
			disposeCharacter(player.group); // 釋放舊角色的模型與材質資源
			Object.assign(playerSettings, settings); // 將新外觀設定合併到玩家狀態
			player = createPlayer(scene, playerSettings); // 依更新後設定重新建立角色模型
			player.group.position.copy(position); // 還原玩家目前所在位置
			player.group.rotation.y = rotation; // 還原玩家目前面向
			player.route = route; // 保留目前的點擊移動目標
			player.moving = route.length > 0; // 依剩餘路徑恢復移動狀態
		} // 結束玩家外觀即時更新
		updateCamera(); // 套用初始斜俯視攝影機位置
		return { // 回傳供 p5.js 呼叫的場景控制方法
			render: function (delta) { // 更新動畫並繪製一個 Three.js 影格
				elapsed += Math.min(delta, 0.05); // 累加經過時間並限制單影格步進
				updateRemotePlayers(Math.min(delta, 0.05)); // 平滑移動其他旅人的遠端角色
				updateMover(walker, bridges[0], elapsed, 13, 0.12, true); // 讓行人沿第一條橋梁來回走動
				updateMover(cyclist, bridges[1], elapsed, 10, 0.56, false); // 讓騎士沿第二條橋梁來回騎乘
				updatePlayer(Math.min(delta, 0.05), elapsed); // 更新玩家點擊路徑與膠囊關節動畫
				updateStampArrival(); // 檢查玩家進入印章範圍並更新集章顏色
				renderer.domElement.dataset.playerX = player.group.position.x.toFixed(2); // 保存玩家水平座標供狀態檢查
				renderer.domElement.dataset.playerZ = player.group.position.z.toFixed(2); // 保存玩家深度座標供狀態檢查
				updateCameraFollow(Math.min(delta, 0.05)); // 平滑跟隨方向鍵或滑鼠路徑移動的玩家
				renderer.render(scene, camera); // 繪製更新後的 3D 場景
			}, // 結束場景影格繪製方法
			syncRemotePlayers: syncRemotePlayers, // 提供多人名冊同步其他旅人的方法
			getLocalPlayerState: function () { // 提供本機玩家位置與面向供多人同步
				return { x: player.group.position.x, z: player.group.position.z, r: player.group.rotation.y, name: playerSettings.nickname }; // 回傳位置面向與暱稱
			}, // 結束本機玩家狀態查詢
			setNightMode: setNightMode, // 提供介面呼叫的日夜切換方法
			setPlayerSettings: setPlayerSettings, // 提供表單更新玩家外觀的方法
			movePlayerByInput: movePlayerByInput, // 提供 p5 方向鍵使用斜視角移動玩家
			getStampMarkers: getStampMarkers, // 提供 p5.js 繪製五個白色膠囊標籤的位置
			getStampStatus: getStampStatus, // 提供 p5.js 繪製集章進度與地點說明的狀態
			goToStamp: goToStamp, // 提供白色標籤點擊後的玩家導航方法
			answerStamp: answerStamp, // 提供 p5.js 提交英文選擇題答案的方法
			dismissStampQuestion: dismissStampQuestion, // 提供答對後關閉題目結果的方法
			setViewSize: function (size) { // 設定滾輪縮放比例
				viewSize = size; // 儲存 p5.js 傳入的視野縮放倍率
				updateCamera(); // 立即更新攝影機距離
			}, // 結束縮放比例設定方法
			resize: function (width, height) { // 更新畫布與攝影機的視口尺寸
				camera.aspect = width / Math.max(height, 1); // 依新視口更新攝影機長寬比例
				renderer.setSize(width, height); // 更新 Three.js 畫布尺寸
				updateCamera(); // 依新的螢幕比例重新取景
			}, // 結束視口尺寸更新方法
			dispose: function () { // 釋放場景畫布與 WebGL 資源
				renderer.domElement.removeEventListener("pointerdown", onPointerDown); // 移除畫布左鍵攝影機旋轉事件
				renderer.domElement.removeEventListener("pointermove", onPointerMove); // 移除滑鼠移動事件
				renderer.domElement.removeEventListener("pointerup", onPointerUp); // 移除放開滑鼠事件
				renderer.domElement.removeEventListener("pointercancel", onPointerUp); // 移除拖曳取消事件
				renderer.domElement.removeEventListener("wheel", onWheel); // 移除場景滾輪縮放事件
				renderer.dispose(); // 釋放 Three.js 渲染器資源
				renderer.domElement.remove(); // 從頁面移除 Three.js 畫布
			} // 結束場景資源釋放方法
		}; // 結束場景控制方法回傳
	} // 結束 Three.js 場景建立函式
	return { create: create }; // 提供建立場景的公開方法
})(); // 結束 Three.js 場景模組
