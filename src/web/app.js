"use strict";

const MIB = 1024 * 1024;
const PING_ROUNDS = 12;
const PING_WARMUP = 2;
const PROGRESS_INTERVAL_MS = 100;

// Aim each direction at a few seconds, then scale the next request to fit the
// remaining time. Slow links stay small; fast links grow without user input.
const TARGET_SECONDS = 5;
const FIRST_CHUNK = 512 * 1024;
const MAX_DOWNLOAD_CHUNK = 256 * MIB;
const MAX_UPLOAD_CHUNK = 256 * MIB;
const UPLOAD_SEED_BYTES = 4 * MIB;

const els = {
    toggle: document.getElementById("toggle"),
    pageTitle: document.getElementById("page-title"),
    live: document.getElementById("live"),
    phase: document.getElementById("phase"),
    readingValue: document.getElementById("reading-value"),
    readingUnit: document.getElementById("reading-unit"),
    result: document.getElementById("result"),
    resultDownloadBar: document.getElementById("result-download-bar"),
    resultDownloadRate: document.getElementById("result-download-rate"),
    resultUploadBar: document.getElementById("result-upload-bar"),
    resultUploadRate: document.getElementById("result-upload-rate"),
    resultPing: document.getElementById("result-ping"),
    chart: document.getElementById("chart"),
};

let running = false;
let controller = null;
let activeXhr = null;

const chart = {
    svg: null,
    samples: [],
    peak: 1,
    visible: false,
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

function setPhase(kind, label) {
    document.body.dataset.phase = kind;
    els.phase.textContent = label;
}

function setReading(value, unit) {
    els.readingValue.textContent = value;
    els.readingUnit.textContent = unit;
}

function showLive(kind, label, value, unit) {
    els.live.hidden = false;
    els.result.hidden = true;
    setPhase(kind, label);
    setReading(value, unit);
}

function initChart() {
    if (!globalThis.d3) {
        throw new Error("D3 failed to load");
    }
    chart.svg = globalThis.d3.select("#chart-svg");
    window.addEventListener("resize", () => {
        if (chart.visible) renderChart();
    });
}

function startChart() {
    chart.samples = [{ t: 0, speed: 0 }];
    chart.peak = 1;
    chart.visible = true;
    els.chart.hidden = false;
    renderChart();
}

function stopChart() {
    chart.visible = false;
    els.chart.hidden = true;
}

function recordChart(speed, elapsed) {
    const value = Math.max(0, Number.isFinite(speed) ? speed : 0);
    chart.samples.push({ t: Math.max(0, elapsed), speed: value });
    chart.peak = Math.max(chart.peak, value);
    renderChart();
}

function renderChart() {
    if (!chart.svg || !chart.visible) return;

    const box = els.chart.getBoundingClientRect();
    const width = Math.max(1, box.width);
    const height = Math.max(1, box.height);
    const d3 = globalThis.d3;

    chart.svg.attr("viewBox", `0 0 ${width} ${height}`).attr("preserveAspectRatio", "none");
    chart.svg.selectAll("*").remove();

    const gradient = chart.svg
        .append("defs")
        .append("linearGradient")
        .attr("id", "chart-gradient")
        .attr("x1", "0")
        .attr("y1", "0")
        .attr("x2", "0")
        .attr("y2", "1");
    gradient.append("stop").attr("class", "chart-stop-top").attr("offset", "0%");
    gradient.append("stop").attr("class", "chart-stop-bottom").attr("offset", "100%");

    const x = d3.scaleLinear().domain([0, TARGET_SECONDS]).range([0, width]).clamp(true);
    const y = d3.scaleLinear().domain([0, chart.peak]).range([height * 0.08, height * 0.76]).clamp(true);
    const points = chart.samples.length ? chart.samples : [{ t: 0, speed: 0 }];
    const area = d3
        .area()
        .x((d) => x(d.t))
        .y0(height)
        .y1((d) => height - y(d.speed))
        .curve(d3.curveMonotoneX);
    chart.svg.append("path").attr("class", "chart-area").attr("d", area(points));
}

function setBusy(busy) {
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
    showLive("ping", "Ping", "0.00", "ms");
    stopChart();
    const samples = [];

    for (let i = 1; i <= PING_ROUNDS; i++) {
        const started = performance.now();
        const response = await fetch(`/api/ping?r=${Math.random()}`, {
            cache: "no-store",
            signal,
        });
        await response.arrayBuffer();
        const rtt = performance.now() - started;
        if (!response.ok) {
            throw new Error(`ping failed (${response.status})`);
        }
        if (i > PING_WARMUP) {
            samples.push(rtt);
            setReading(fmtLatency(median(samples)), "ms");
        }
    }

    return median(samples);
}

function nextChunkSize(bytesPerSecond, elapsedSeconds) {
    const remaining = Math.max(0.25, TARGET_SECONDS - elapsedSeconds);
    return Math.max(1, Math.round(bytesPerSecond * remaining));
}

async function measureDownload(signal) {
    showLive("download", "Download", "0.00", "Mbps");
    startChart();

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
                setReading(fmtMbps(mbps), "Mbps");
                recordChart(mbps, elapsed);
                lastUpdate = now;
            }
        }

        const now = performance.now();
        const elapsed = (now - started) / 1000;
        const mbps = elapsed > 0 ? (total * 8) / elapsed / 1e6 : 0;
        setReading(fmtMbps(mbps), "Mbps");
        recordChart(mbps, elapsed);
        lastUpdate = now;

        if (elapsed >= TARGET_SECONDS) break;

        nextBytes = clamp(
            nextChunkSize(total / elapsed, elapsed),
            FIRST_CHUNK,
            MAX_DOWNLOAD_CHUNK,
        );
    }

    const elapsed = (performance.now() - started) / 1000;
    return elapsed > 0 ? (total * 8) / elapsed / 1e6 : 0;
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
    showLive("upload", "Upload", "0.00", "Mbps");
    startChart();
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
            setReading(fmtMbps(mbps), "Mbps");
            recordChart(mbps, elapsed);
            lastUpdate = now;
        });

        total += nextBytes;
        const now = performance.now();
        const elapsed = (now - started) / 1000;
        const mbps = elapsed > 0 ? (total * 8) / elapsed / 1e6 : 0;
        setReading(fmtMbps(mbps), "Mbps");
        recordChart(mbps, elapsed);
        lastUpdate = now;

        if (elapsed >= TARGET_SECONDS) break;

        nextBytes = clamp(
            nextChunkSize(total / elapsed, elapsed),
            FIRST_CHUNK,
            MAX_UPLOAD_CHUNK,
        );
    }

    const elapsed = (performance.now() - started) / 1000;
    return elapsed > 0 ? (total * 8) / elapsed / 1e6 : 0;
}

function showResult(ping, download, upload) {
    stopChart();
    els.live.hidden = true;
    els.pageTitle.textContent = "Test Result";
    els.toggle.textContent = "Test again";
    document.body.dataset.phase = "complete";

    const peak = Math.max(download, upload, 0.0001);
    els.resultDownloadRate.textContent = `${fmtMbps(download)} Mbps`;
    els.resultUploadRate.textContent = `${fmtMbps(upload)} Mbps`;
    els.resultPing.textContent = fmtLatency(ping);

    els.resultDownloadBar.style.width = "0%";
    els.resultUploadBar.style.width = "0%";
    els.result.hidden = false;

    requestAnimationFrame(() => {
        els.resultDownloadBar.style.width = `${clamp((download / peak) * 100, 0, 100)}%`;
        els.resultUploadBar.style.width = `${clamp((upload / peak) * 100, 0, 100)}%`;
    });
}

async function run() {
    if (running) return;
    running = true;
    controller = new AbortController();
    activeXhr = null;

    els.result.hidden = true;
    els.pageTitle.textContent = "";
    setBusy(true);

    try {
        const ping = await measurePing(controller.signal);
        const download = await measureDownload(controller.signal);
        const upload = await measureUpload(controller.signal);
        showResult(ping, download, upload);
    } catch (error) {
        stopChart();
        if (error?.name === "AbortError") {
            showLive("stopped", "Stopped", "—", "");
        } else {
            console.error(error);
            showLive("error", "Test failed", "—", "");
        }
        els.pageTitle.textContent = "";
        els.toggle.textContent = "Start test";
    } finally {
        running = false;
        controller = null;
        activeXhr = null;
    }
}

initChart();
els.toggle.addEventListener("click", () => {
    if (running) {
        controller?.abort();
        activeXhr?.abort();
    } else {
        run();
    }
});

// The reference experience starts measuring as soon as the page opens.
run();
