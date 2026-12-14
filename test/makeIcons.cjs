// Renders public/icons/icon.svg to the PNG sizes iOS and Android need.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
(async () => {
    const svg = fs.readFileSync(path.join(__dirname, "../public/icons/icon.svg"), "utf-8");
    const b = await chromium.launch();
    for (const [name, size] of [["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]]) {
        const p = await b.newPage({ viewport: { width: size, height: size } });
        await p.setContent(`<style>*{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`);
        await p.screenshot({ path: path.join(__dirname, "../public/icons", name) });
        await p.close();
    }
    await b.close();
})();
