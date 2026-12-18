use topcoat::{
    context::Cx,
    view::{View, view},
};

pub fn page(cx: &Cx) -> impl View {
    view! {
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="color-scheme" content="light dark">
            <meta name="description" content="Self-hosted download and upload speed test for your homelab.">
            <title>"Speedtest"</title>
            <link rel="stylesheet" href="/style.css">
            <script src="/d3.min.js" defer=""></script>
            <script src="/app.js" defer=""></script>
        </head>
        <body data-phase="download">
            <div class="app">
                <header class="topbar">
                    <div class="brand">"Speedtest"</div>
                    <span class="topbar-title" id="page-title"></span>
                    <button id="toggle" class="top-action" type="button">"Stop test"</button>
                </header>

                <main class="stage">
                    <section class="live" id="live" aria-live="polite">
                        <p class="phase" id="phase">"Starting…"</p>
                        <p class="reading"><span id="reading-value">"0.00"</span><small id="reading-unit">"Mbps"</small></p>
                        <div class="link-icon" aria-hidden="true">
                            <svg viewBox="0 0 76 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                                <circle cx="12" cy="12" r="8.5"></circle>
                                <path d="M3.5 12h17M12 3.5c2.8 2.6 2.8 14.4 0 17M12 3.5c-2.8 2.6-2.8 14.4 0 17"></path>
                                <circle class="signal-dot dot-1" cx="30" cy="12" r="1.4" fill="currentColor" stroke="none"></circle>
                                <circle class="signal-dot dot-2" cx="36" cy="12" r="1.4" fill="currentColor" stroke="none"></circle>
                                <circle class="signal-dot dot-3" cx="42" cy="12" r="1.4" fill="currentColor" stroke="none"></circle>
                                <rect x="51" y="5" width="18" height="11" rx="1.5"></rect>
                                <path d="M47 19h26"></path>
                            </svg>
                        </div>
                    </section>

                    <section class="result" id="result" hidden="">
                        <div class="result-row result-download">
                            <div class="result-track" aria-hidden="true"><i id="result-download-bar"></i></div>
                            <span class="result-rate">
                                <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2v10M3.2 8.2 7 12l3.8-3.8"></path></svg>
                                <span id="result-download-rate">"—"</span>
                            </span>
                        </div>
                        <div class="result-row result-upload">
                            <div class="result-track" aria-hidden="true"><i id="result-upload-bar"></i></div>
                            <span class="result-rate">
                                <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 12V2M3.2 5.8 7 2l3.8 3.8"></path></svg>
                                <span id="result-upload-rate">"—"</span>
                            </span>
                        </div>
                        <p class="result-ping">"Ping: "<span id="result-ping">"—"</span>" ms"</p>
                    </section>
                </main>

                <div class="chart" id="chart" aria-hidden="true" hidden="">
                    <svg id="chart-svg"></svg>
                </div>
            </div>
        </body>
        </html>
    }
}
