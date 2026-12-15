// Renders an icon.svg to the PNG sizes iOS and Android need.
// node test/makeIcons.cjs [icons dir]   (default: public/icons, Driftcord's)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
(async () => {
    const dir = path.resolve(__dirname, "..", process.argv[2] ?? "public/icons");
    const svg = fs.readFileSync(path.join(dir, "icon.svg"), "utf-8");
    const b = await chromium.launch();
    for (const [name, size] of [["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]]) {
        const p = await b.newPage({ viewport: { width: size, height: size } });
        await p.setContent(`<style>*{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`);
        await p.screenshot({ path: path.join(dir, name) });
        await p.close();
    }
    await b.close();
})();
