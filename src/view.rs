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
        <body data-state="loading">
            <div class="wrap">
                <header class="topbar">
                    <h1 class="title">"Speedtest"</h1>
                    <button id="toggle" class="primary" type="button" disabled="">"Starting…"</button>
                </header>

                <main>
                    <section class="metrics" aria-label="Connection quality">
                        <div class="metric">
                            <span class="metric-label">"Latency"</span>
                            <span class="metric-value"><b id="latency">"—"</b><small>"ms"</small></span>
                        </div>
                        <div class="metric">
                            <span class="metric-label">"Jitter"</span>
                            <span class="metric-value"><b id="jitter">"—"</b><small>"ms"</small></span>
                        </div>
                        <div class="metric">
                            <span class="metric-label">"Packet loss"</span>
                            <span class="metric-value"><b id="loss">"—"</b><small>"%"</small></span>
                        </div>
                    </section>

                    <section class="charts">
                        <article class="chart-panel chart-download">
                            <header class="chart-head">
                                <span class="chart-name">"Download"</span>
                                <span class="chart-value"><b id="download-value">"0.00"</b><small>"Mbps"</small></span>
                            </header>
                            <div class="chart-body">
                                <svg id="download-chart" aria-hidden="true"></svg>
                                <div class="chart-skeleton" aria-hidden="true"></div>
                            </div>
                        </article>

                        <article class="chart-panel chart-upload">
                            <header class="chart-head">
                                <span class="chart-name">"Upload"</span>
                                <span class="chart-value"><b id="upload-value">"0.00"</b><small>"Mbps"</small></span>
                            </header>
                            <div class="chart-body">
                                <svg id="upload-chart" aria-hidden="true"></svg>
                                <div class="chart-skeleton" aria-hidden="true"></div>
                            </div>
                        </article>
                    </section>
                </main>
            </div>
        </body>
        </html>
    }
}
