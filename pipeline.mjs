#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════
 *  反重力全自动视频生产线 (Antigravity Video Pipeline)
 * ═══════════════════════════════════════════════════════════
 *
 *  使用方法:
 *    node pipeline.mjs "你的新闻文案或文章..."
 *    node pipeline.mjs --file news.txt
 *
 *  可选环境变量:
 *    PEXELS_API_KEY=xxx   → 自动从 Pexels 抓取 B-Roll 素材
 *    VOICE=zh-CN-YunxiNeural  → 更换配音声线
 *
 *  流水线步骤:
 *    1. 智能分镜 → 将文章切成 3-5 个场景
 *    2. 匹配素材 → Pexels API 或使用本地图片
 *    3. 生成配音 → Edge-TTS 中文自然语音
 *    4. 计算时间线 → 音频长度决定总帧数
 *    5. 编排 Root.tsx → 自动覆写源代码
 *    6. 后台渲染 → Remotion 输出 1080P MP4
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ═══ 配置 ═══
const VOICE = process.env.VOICE || 'zh-CN-XiaoxiaoNeural';
const FPS = 30;
const WIDTH = 1920;
const HEIGHT = 1080;
const INTRO_SECONDS = 3;
const OUTRO_SECONDS = 6;
const PEXELS_API_KEY = process.env.PEXELS_API_KEY || '';
const BRAND_NAME = 'AI 深度速递';

// ═══ 色彩轮盘（每个场景自动获得不同主题色）═══
const PALETTES = [
	{ accent: '#818cf8' },  // 靛蓝
	{ accent: '#a78bfa' },  // 紫罗兰
	{ accent: '#34d399' },  // 翡翠绿
	{ accent: '#f472b6' },  // 玫瑰粉
	{ accent: '#60a5fa' },  // 天空蓝
	{ accent: '#fbbf24' },  // 琥珀黄
	{ accent: '#fb923c' },  // 落日橙
	{ accent: '#38bdf8' },  // 水蓝
];

// ═══════════════════════════════════════════════════════════
//  主流水线
// ═══════════════════════════════════════════════════════════
async function main() {
	const inputText = getInputText();

	console.log('\n🎬 ═══════════════════════════════════════');
	console.log('   反重力全自动视频生产线 v1.0');
	console.log('═══════════════════════════════════════════\n');
	console.log(`📝 输入文案长度: ${inputText.length} 字\n`);

	// Step 1: 智能分镜
	console.log('📋 [1/6] 智能分镜...');
	const scenes = splitIntoScenes(inputText);
	scenes.forEach((s, i) =>
		console.log(`   场景 ${i + 1}: 「${s.title}」`),
	);
	console.log('');

	// Step 2: 匹配 B-Roll 素材
	console.log('🖼️  [2/6] 匹配视觉素材...');
	await fetchBRoll(scenes);
	console.log('');

	// Step 3: 生成配音
	console.log('🎤 [3/6] 生成配音（Edge-TTS: ' + VOICE + '）...');
	const voiceText = scenes.map((s) => `${s.title}。${s.body}`).join(' ');
	generateVoice(voiceText);
	console.log('   ✅ 配音就绪\n');

	// Step 4: 计算时间线
	console.log('⏱️  [4/6] 计算时间轴...');
	const audioDuration = getAudioDuration();
	const totalFrames = Math.ceil(audioDuration * FPS);
	const introFrames = INTRO_SECONDS * FPS;
	const outroFrames = OUTRO_SECONDS * FPS;
	const contentFrames = totalFrames - introFrames - outroFrames;
	const framesPerScene = Math.floor(contentFrames / scenes.length);
	console.log(`   总时长: ${audioDuration.toFixed(1)}s → ${totalFrames} 帧`);
	console.log(`   片头: ${introFrames} 帧 | 每场景: ${framesPerScene} 帧 | 片尾: ${outroFrames} 帧\n`);

	// Step 5: 编排 Root.tsx
	console.log('🔧 [5/6] 编排时间线 → 覆写 Root.tsx...');
	writeRootTsx(scenes, totalFrames, introFrames, outroFrames, framesPerScene);
	console.log('   ✅ Root.tsx 已更新\n');

	// Step 6: 渲染
	const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
	const outputFile = `out/video_${timestamp}.mp4`;
	console.log(`🎥 [6/6] 开始渲染 ${WIDTH}×${HEIGHT}...`);
	console.log(`   输出: ${outputFile}\n`);

	execSync(`npx remotion render MyComp ${outputFile}`, {
		cwd: __dirname,
		stdio: 'inherit',
		env: {
			...process.env,
			PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH}`,
		},
	});

	console.log('\n✅ ═══════════════════════════════════════');
	console.log('   视频生成完毕！');
	console.log('═══════════════════════════════════════════');
	console.log(`📁 文件: ${path.join(__dirname, outputFile)}`);
	console.log(`📏 分辨率: ${WIDTH}×${HEIGHT}`);
	console.log(`⏱️  时长: ${audioDuration.toFixed(1)} 秒`);
	console.log(`🎬 场景: ${scenes.length} 个`);
	console.log(`🎤 声线: ${VOICE}`);
	console.log('');
}

// ═══════════════════════════════════════════════════════════
//  辅助函数
// ═══════════════════════════════════════════════════════════

/** 获取输入文本 */
function getInputText() {
	const args = process.argv.slice(2);
	if (args[0] === '--file' && args[1]) {
		return fs.readFileSync(args[1], 'utf-8').trim();
	}
	if (args.length > 0) return args.join(' ');

	console.error('❌ 请提供文案:');
	console.error('   node pipeline.mjs "你的新闻文案..."');
	console.error('   node pipeline.mjs --file news.txt');
	process.exit(1);
}

/** 智能分镜：将长文切成 3-5 个场景 */
function splitIntoScenes(text) {
	const sentences = text
		.replace(/([。！？\.\!\?])/g, '$1|||')
		.split('|||')
		.map((s) => s.trim())
		.filter((s) => s.length > 0);

	const scenes = [];
	let group = [];
	let groupLen = 0;

	for (const sentence of sentences) {
		group.push(sentence);
		groupLen += sentence.length;

		if (groupLen >= 35 || group.length >= 2) {
			const fullText = group.join('');
			const palette = PALETTES[scenes.length % PALETTES.length];

			scenes.push({
				title: extractTitle(fullText),
				body: fullText,
				highlight: extractHighlight(fullText),
				accentColor: palette.accent,
				bgImage: null,
			});

			group = [];
			groupLen = 0;
		}
	}

	// 剩余句子
	if (group.length > 0) {
		const fullText = group.join('');
		const palette = PALETTES[scenes.length % PALETTES.length];
		scenes.push({
			title: extractTitle(fullText),
			body: fullText,
			highlight: extractHighlight(fullText),
			accentColor: palette.accent,
			bgImage: null,
		});
	}

	return scenes.slice(0, 5); // 最多 5 个场景
}

/** 提取标题（取第一个逗号前的内容，或前 14 个字） */
function extractTitle(text) {
	const commaIdx = text.indexOf('，');
	if (commaIdx > 0 && commaIdx <= 18) return text.slice(0, commaIdx);
	return text.slice(0, Math.min(14, text.length));
}

/** 提取高亮关键词（数字或震撼词） */
function extractHighlight(text) {
	const numMatch = text.match(/\d+[\%％亿万倍分]/);
	if (numMatch) return numMatch[0];

	const kwMatch = text.match(
		/(突破|超越|颠覆|首次|震撼|极致|革命性|史无前例|全球首个|巅峰|跨越)/,
	);
	if (kwMatch) return kwMatch[0];

	return '';
}

/** 使用 Edge-TTS 生成配音 */
function generateVoice(text) {
	const safeText = text.replace(/"/g, '\\"').replace(/'/g, "'");
	execSync(
		`python3 -m edge_tts --voice ${VOICE} --text "${safeText}" --write-media public/pro_voice.mp3`,
		{ cwd: __dirname, stdio: 'pipe' },
	);
}

/** 获取音频时长 */
function getAudioDuration() {
	const result = execSync(
		'ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 public/pro_voice.mp3',
		{ cwd: __dirname, encoding: 'utf-8' },
	);
	return parseFloat(result.trim());
}

/** 匹配 B-Roll 素材（Pexels API 或本地图片） */
async function fetchBRoll(scenes) {
	if (PEXELS_API_KEY) {
		console.log('   🌐 Pexels API 已启用，正在抓取素材...');
		for (let i = 0; i < scenes.length; i++) {
			const keyword = scenes[i].title;
			try {
				const resp = await fetch(
					`https://api.pexels.com/v1/search?query=${encodeURIComponent(keyword)}&per_page=1&size=large&orientation=landscape`,
					{ headers: { Authorization: PEXELS_API_KEY } },
				);
				const data = await resp.json();
				if (data.photos && data.photos.length > 0) {
					const imageUrl = data.photos[0].src.landscape;
					const imgResp = await fetch(imageUrl);
					const buffer = Buffer.from(await imgResp.arrayBuffer());
					const imgPath = `auto_bg_${i + 1}.jpg`;
					fs.writeFileSync(path.join(__dirname, 'public', imgPath), buffer);
					scenes[i].bgImage = imgPath;
					console.log(`   ✅ 场景 ${i + 1}: 已下载 "${keyword}"`);
				}
			} catch (e) {
				console.log(`   ⚠️ 场景 ${i + 1}: 获取失败，使用渐变背景`);
			}
		}
	} else {
		// 使用本地已有的图片
		const localImages = fs
			.readdirSync(path.join(__dirname, 'public'))
			.filter((f) => f.match(/^scene\d+\.png$/))
			.sort();

		if (localImages.length > 0) {
			for (let i = 0; i < scenes.length; i++) {
				scenes[i].bgImage = localImages[i % localImages.length];
			}
			console.log(`   ✅ 使用本地素材 (${localImages.length} 张)`);
		} else {
			console.log('   ℹ️ 无本地素材，使用纯渐变背景');
		}
		console.log(
			'   💡 如需自动抓取 B-Roll，请设置: PEXELS_API_KEY=xxx node pipeline.mjs ...',
		);
	}
}

/** 覆写 Root.tsx（注入场景数据和时间线参数） */
function writeRootTsx(scenes, totalFrames, introFrames, outroFrames, framesPerScene) {
	const scenesJson = JSON.stringify(scenes, null, '\t');

	const content = `import './index.css';
import { Composition } from 'remotion';
import { MyComposition } from './Composition';
import type { SceneConfig } from './Composition';

/* ═══════════════════════════════════════════════════════════
   ⚡ 由 pipeline.mjs 自动生成 — 请勿手动编辑
   生成时间: ${new Date().toISOString()}
   场景数量: ${scenes.length}
   总帧数: ${totalFrames}
   ═══════════════════════════════════════════════════════════ */
const scenes: SceneConfig[] = ${scenesJson};

export const RemotionRoot: React.FC = () => {
\treturn (
\t\t<>
\t\t\t<Composition
\t\t\t\tid="MyComp"
\t\t\t\tcomponent={MyComposition}
\t\t\t\tdurationInFrames={${totalFrames}}
\t\t\t\tfps={${FPS}}
\t\t\t\twidth={${WIDTH}}
\t\t\t\theight={${HEIGHT}}
\t\t\t\tdefaultProps={{
\t\t\t\t\tscenes,
\t\t\t\t\tintroFrames: ${introFrames},
\t\t\t\t\toutroFrames: ${outroFrames},
\t\t\t\t\tframesPerScene: ${framesPerScene},
\t\t\t\t\taudioFile: 'pro_voice.mp3',
\t\t\t\t\tbrandName: '${BRAND_NAME}',
\t\t\t\t}}
\t\t\t/>
\t\t</>
\t);
};
`;
	fs.writeFileSync(path.join(__dirname, 'src/Root.tsx'), content);
}

// ═══ 启动 ═══
main().catch((err) => {
	console.error('❌ Pipeline 错误:', err.message);
	process.exit(1);
});
