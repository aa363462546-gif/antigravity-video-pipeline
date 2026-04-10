import express from 'express';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/out', express.static(path.join(__dirname, 'out')));

// 全局任务存储
const activeJobs = new Map();

// 启动渲染任务
app.post('/api/start_render', async (req, res) => {
	const { script, lang, mode, backgroundPack } = req.body;

	if (!script) {
		return res.status(400).json({ success: false, error: '请输入文案内容' });
	}

	const outDir = path.join(__dirname, 'out');
	if (!fs.existsSync(outDir)) {
		fs.mkdirSync(outDir, { recursive: true });
	}

	const timestamp = Date.now();
	const jobId = timestamp.toString();
	const filename = `video_${timestamp}.mp4`;
	const outputPath = path.join(outDir, filename);

	const scriptPath = path.join(__dirname, `temp_script_${jobId}.txt`);
	fs.writeFileSync(scriptPath, script);

	// 使用 spawn 代替 exec，以流式获取 stdout
	const child = spawn('node', ['execute_pipeline.mjs', lang, scriptPath, outputPath, mode || 'full', backgroundPack || 'auto'], {
		cwd: __dirname,
		env: {
			...process.env,
			PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH}`,
		}
	});

	activeJobs.set(jobId, {
		child,
		logs: [],
		status: 'running', // running | success | error
		finalUrl: `/out/${filename}`
	});

	// 实时的将新日志塞入队列
	child.stdout.on('data', (data) => {
		const lines = data.toString().split('\n').filter(l => l.length > 0);
		activeJobs.get(jobId).logs.push(...lines);
	});
	child.stderr.on('data', (data) => {
		const lines = data.toString().split('\n').filter(l => l.length > 0);
		activeJobs.get(jobId).logs.push(...lines);
	});

	child.on('close', (code) => {
		if (code === 0 && fs.existsSync(outputPath)) {
			activeJobs.get(jobId).status = 'success';
		} else {
			activeJobs.get(jobId).status = 'error';
		}
	});

	res.json({ success: true, jobId });
});

// SSE 实时流媒体日志接口
app.get('/api/progress', (req, res) => {
	const { jobId } = req.query;
	const job = activeJobs.get(jobId);

	if (!job) {
		return res.status(404).json({ error: 'Job not found' });
	}

	res.setHeader('Content-Type', 'text/event-stream');
	res.setHeader('Cache-Control', 'no-cache');
	res.setHeader('Connection', 'keep-alive');

	let lastSentIndex = 0;

	// 定时将积压的新日志发送给前端
	const timer = setInterval(() => {
		if (lastSentIndex < job.logs.length) {
			const newLogs = job.logs.slice(lastSentIndex);
			for (const line of newLogs) {
				res.write(`data: ${JSON.stringify({ type: 'log', message: line })}\n\n`);
			}
			lastSentIndex = job.logs.length;
		}

		if (job.status !== 'running') {
			res.write(`data: ${JSON.stringify({ type: 'finish', status: job.status, url: job.finalUrl })}\n\n`);
			clearInterval(timer);
			res.end();
		}
	}, 200);

	// 连接断开时清理
	req.on('close', () => {
		clearInterval(timer);
	});
});

const PORT = 3002;
app.listen(PORT, () => {
	console.log('╔══════════════════════════════════════════╗');
	console.log('║   🚀 反重力视频生成器 SERVER 启动中...    ║');
	console.log(`║   👉 浏览器访问: http://localhost:${PORT}   ║`);
	console.log('╚══════════════════════════════════════════╝');
});
