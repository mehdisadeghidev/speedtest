"use strict";

const MIB = 1024 * 1024;
const PING_ROUNDS = 12;
const PING_WARMUP = 2;
const PROGRESS_INTERVAL_MS = 100;
const LOADING_MS = 2000;

// Aim each direction at a few seconds, then scale the next request to fit the
// remaining time. Slow links stay small; fast links grow without user input.
const TARGET_SECONDS = 5;
const FIRST_CHUNK = 512 * 1024;
const MAX_DOWNLOAD_CHUNK = 256 * MIB;
const MAX_UPLOAD_CHUNK = 256 * MIB;
const UPLOAD_SEED_BYTES = 4 * MIB;

const els = {
    toggle: document.getElementById("toggle"),
    latency: document.getElementById("latency"),
    jitter: document.getElementById("jitter"),
    loss: document.getElementById("loss"),
};

let running = false;
let controller = null;
let activeXhr = null;

const charts = {
    download: {
        name: "download",
        svg: null,
        value: document.getElementById("download-value"),
        samples: [],
        peak: 1,
    },
    upload: {
        name: "upload",
        svg: null,
        value: document.getElementById("upload-value"),
        samples: [],
        peak: 1,
    },
};

function abortError() {
    return new DOMException("Aborted", "AbortError");
}

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function fmtLatency(value) {
    return value < 10 ? value.toFixed(2) : value.toFixed(1);
}

function fmtLoss(value) {
    return value === 0 ? "0" : value.toFixed(1);
}

function fmtMbps(value) {
    return value.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
        ? (sorted[middle - 1] + sorted[middle]) / 2
        : sorted[middle];
}

function jitterOf(samples) {
    if (samples.length < 2) return null;
    let total = 0;
    for (let i = 1; i < samples.length; i++) {
        total += Math.abs(samples[i] - samples[i - 1]);
    }
    return total / (samples.length - 1);
}

function setState(state) {
    document.body.dataset.state = state;
}

function setChartValue(chart, speed) {
    chart.value.textContent = fmtMbps(speed);
}

function initCharts() {
    if (!globalThis.d3) {
        throw new Error("D3 failed to load");
    }
    for (const chart of Object.values(charts)) {
        chart.svg = globalThis.d3.select(`#${chart.name}-chart`);
    }
    window.addEventListener("resize", () => {
        for (const chart of Object.values(charts)) renderChart(chart);
    });
}

function renderChart(chart) {
    if (!chart.svg) return;

    const box = chart.svg.node().parentElement.getBoundingClientRect();
    const width = Math.max(1, box.width);
    const height = Math.max(1, box.height);
    const d3 = globalThis.d3;

    chart.svg
        .attr("viewBox", `0 0 ${width} ${height}`)
        .attr("preserveAspectRatio", "none");
    chart.svg.selectAll("*").remove();

    const gradientId = `grad-${chart.name}`;
    const gradient = chart.svg
        .append("defs")
        .append("linearGradient")
        .attr("id", gradientId)
        .attr("x1", "0")
        .attr("y1", "0")
        .attr("x2", "0")
        .attr("y2", "1");
    gradient.append("stop").attr("class", "chart-stop-top").attr("offset", "0%");
    gradient.append("stop").attr("class", "chart-stop-bottom").attr("offset", "100%");

    const x = d3
        .scaleLinear()
        .domain([0, TARGET_SECONDS])
        .range([0, width])
        .clamp(true);
    const y = d3
        .scaleLinear()
        .domain([0, Math.max(1, chart.peak)])
        .range([height - 6, 8])
        .clamp(true);
    const points = chart.samples.length ? chart.samples : [{ t: 0, speed: 0 }];

    const area = d3
        .area()
        .x((d) => x(d.t))
        .y0(height)
        .y1((d) => y(d.speed))
        .curve(d3.curveMonotoneX);
    const line = d3
        .line()
        .x((d) => x(d.t))
        .y((d) => y(d.speed))
        .curve(d3.curveMonotoneX);

    chart.svg
        .append("path")
        .attr("class", "chart-area")
        .attr("fill", `url(#${gradientId})`)
        .attr("d", area(points));
    chart.svg.append("path").attr("class", "chart-line").attr("d", line(points));
}

function resetChart(chart) {
    chart.samples = [{ t: 0, speed: 0 }];
    chart.peak = 1;
    setChartValue(chart, 0);
    renderChart(chart);
}

function updateChart(chart, speed, elapsed) {
    const value = Math.max(0, Number.isFinite(speed) ? speed : 0);
    chart.samples.push({ t: Math.max(0, elapsed), speed: value });
    chart.peak = Math.max(chart.peak, value);
    setChartValue(chart, value);
    renderChart(chart);
}

function setBusy(busy) {
    els.toggle.disabled = false;
    els.toggle.textContent = busy ? "Stop test" : "Start test";
}

function delayed(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            reject(abortError());
            return;
        }
        const onAbort = () => {
            clearTimeout(timer);
            reject(abortError());
        };
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        signal.addEventListener("abort", onAbort, { once: true });
    });
}

async function measurePing(signal) {
    setState("ping");

    const samples = [];
    let attempts = 0;
    let losses = 0;

    const publish = () => {
        const latency = samples.length ? median(samples) : null;
        const jitter = jitterOf(samples);
        const loss = attempts ? (losses / attempts) * 100 : 0;
        els.latency.textContent = latency === null ? "—" : fmtLatency(latency);
        els.jitter.textContent = jitter === null ? "—" : fmtLatency(jitter);
        els.loss.textContent = fmtLoss(loss);
    };

    for (let i = 1; i <= PING_ROUNDS; i++) {
        const started = performance.now();
        try {
            const response = await fetch(`/api/ping?r=${Math.random()}`, {
                cache: "no-store",
                signal,
            });
            await response.arrayBuffer();
            if (!response.ok) {
                throw new Error(`ping failed (${response.status})`);
            }
        } catch (error) {
            if (error?.name === "AbortError") throw error;
            if (i > PING_WARMUP) {
                attempts++;
                losses++;
                publish();
            }
            continue;
        }

        if (i > PING_WARMUP) {
            attempts++;
            samples.push(performance.now() - started);
            publish();
        }
    }

    publish();
    return {
        latency: samples.length ? median(samples) : null,
        jitter: jitterOf(samples),
        loss: attempts ? (losses / attempts) * 100 : 0,
    };
}

function nextChunkSize(bytesPerSecond, elapsedSeconds) {
    const remaining = Math.max(0.25, TARGET_SECONDS - elapsedSeconds);
    return Math.max(1, Math.round(bytesPerSecond * remaining));
}

async function measureDownload(signal) {
    setState("download");
    resetChart(charts.download);

    const started = performance.now();
    let total = 0;
    let nextBytes = FIRST_CHUNK;
    let lastUpdate = started;

    for (;;) {
        const response = await fetch(
            `/api/download?bytes=${nextBytes}&r=${Math.random()}`,
            { cache: "no-store", signal },
        );
        if (!response.ok || !response.body) {
            throw new Error(`download failed (${response.status})`);
        }

        const reader = response.body.getReader();
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;

            total += value.byteLength;
            const now = performance.now();
            const elapsed = (now - started) / 1000;
            if (now - lastUpdate >= PROGRESS_INTERVAL_MS) {
                const mbps = elapsed > 0 ? (total * 8) / elapsed / 1e6 : 0;
                updateChart(charts.download, mbps, elapsed);
                lastUpdate = now;
            }
        }

        const now = performance.now();
        const elapsed = (now - started) / 1000;
        const mbps = elapsed > 0 ? (total * 8) / elapsed / 1e6 : 0;
        updateChart(charts.download, mbps, elapsed);
        lastUpdate = now;

        if (elapsed >= TARGET_SECONDS) break;

        nextBytes = clamp(
            nextChunkSize(total / elapsed, elapsed),
            FIRST_CHUNK,
            MAX_DOWNLOAD_CHUNK,
        );
    }

    const elapsed = (performance.now() - started) / 1000;
    const result = elapsed > 0 ? (total * 8) / elapsed / 1e6 : 0;
    setChartValue(charts.download, result);
    return result;
}

function randomBytes(size) {
    const bytes = new Uint8Array(size);
    const cryptoApi = globalThis.crypto;
    if (cryptoApi?.getRandomValues) {
        for (let offset = 0; offset < size; offset += 65536) {
            const end = Math.min(size, offset + 65536);
            cryptoApi.getRandomValues(bytes.subarray(offset, end));
        }
    } else {
        for (let i = 0; i < size; i++) {
            bytes[i] = (Math.random() * 256) | 0;
        }
    }
    return bytes;
}

function uploadPayload(bytes, seed) {
    if (bytes <= seed.byteLength) {
        return seed.subarray(0, bytes);
    }

    const parts = [];
    let remaining = bytes;
    while (remaining > 0) {
        const length = Math.min(remaining, seed.byteLength);
        parts.push(seed.subarray(0, length));
        remaining -= length;
    }
    return new Blob(parts, { type: "application/octet-stream" });
}

function uploadChunk(payload, signal, onProgress) {
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            reject(abortError());
            return;
        }

        const xhr = new XMLHttpRequest();
        activeXhr = xhr;
        let settled = false;

        const finish = (settle, value) => {
            if (settled) return;
            settled = true;
            activeXhr = null;
            signal.removeEventListener("abort", onAbort);
            settle(value);
        };
        const onAbort = () => {
            xhr.abort();
            finish(reject, abortError());
        };
        signal.addEventListener("abort", onAbort, { once: true });

        xhr.open("POST", `/api/upload?r=${Math.random()}`);
        xhr.setRequestHeader("Content-Type", "application/octet-stream");
        xhr.timeout = 120000;

        xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) onProgress(event.loaded, event.total);
        };

        xhr.onload = () => {
            if (xhr.status < 200 || xhr.status >= 300) {
                finish(reject, new Error(`upload failed (${xhr.status})`));
                return;
            }
            finish(resolve, undefined);
        };
        xhr.onerror = () => finish(reject, new Error("upload failed"));
        xhr.ontimeout = () => finish(reject, new Error("upload timed out"));
        xhr.onabort = () => finish(reject, abortError());

        xhr.send(payload);
    });
}

async function measureUpload(signal) {
    setState("upload");
    resetChart(charts.upload);
    await delayed(20, signal);
    const seed = randomBytes(UPLOAD_SEED_BYTES);

    const started = performance.now();
    let total = 0;
    let nextBytes = FIRST_CHUNK;
    let lastUpdate = started;

    for (;;) {
        const payload = uploadPayload(nextBytes, seed);
        await uploadChunk(payload, signal, (loaded) => {
            const now = performance.now();
            if (now - lastUpdate < PROGRESS_INTERVAL_MS) return;

            const elapsed = (now - started) / 1000;
            const transferred = total + loaded;
            const mbps = elapsed > 0 ? (transferred * 8) / elapsed / 1e6 : 0;
            updateChart(charts.upload, mbps, elapsed);
            lastUpdate = now;
        });

        total += nextBytes;
        const now = performance.now();
        const elapsed = (now - started) / 1000;
        const mbps = elapsed > 0 ? (total * 8) / elapsed / 1e6 : 0;
        updateChart(charts.upload, mbps, elapsed);
        lastUpdate = now;

        if (elapsed >= TARGET_SECONDS) break;

        nextBytes = clamp(
            nextChunkSize(total / elapsed, elapsed),
            FIRST_CHUNK,
            MAX_UPLOAD_CHUNK,
        );
    }

    const elapsed = (performance.now() - started) / 1000;
    const result = elapsed > 0 ? (total * 8) / elapsed / 1e6 : 0;
    setChartValue(charts.upload, result);
    return result;
}

function showResult(ping, download, upload) {
    setState("complete");

    setChartValue(charts.download, download);
    setChartValue(charts.upload, upload);
    els.latency.textContent =
        ping.latency === null ? "—" : fmtLatency(ping.latency);
    els.jitter.textContent = ping.jitter === null ? "—" : fmtLatency(ping.jitter);
    els.loss.textContent = fmtLoss(ping.loss);

    els.toggle.disabled = false;
    els.toggle.textContent = "Test again";
}

async function run() {
    if (running) return;
    running = true;
    controller = new AbortController();
    activeXhr = null;

    resetChart(charts.download);
    resetChart(charts.upload);
    els.latency.textContent = "—";
    els.jitter.textContent = "—";
    els.loss.textContent = "—";
    setBusy(true);

    try {
        const ping = await measurePing(controller.signal);
        const download = await measureDownload(controller.signal);
        const upload = await measureUpload(controller.signal);
        showResult(ping, download, upload);
    } catch (error) {
        if (error?.name === "AbortError") {
            setState("stopped");
        } else {
            console.error(error);
            setState("error");
        }
        setBusy(false);
    } finally {
        running = false;
        controller = null;
        activeXhr = null;
    }
}

initCharts();
els.toggle.addEventListener("click", () => {
    if (running) {
        controller?.abort();
        activeXhr?.abort();
    } else {
        run();
    }
});

// Show the loading skeleton briefly before measuring.
setTimeout(run, LOADING_MS);
