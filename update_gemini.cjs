const fs = require('fs');
const path = require('path');

const directory = process.cwd();

function searchAndReplace(dir) {
    const files = fs.readdirSync(dir);
    for (const file of files) {
        const fullPath = path.join(dir, file);
        if (fs.statSync(fullPath).isDirectory()) {
            if (file !== 'node_modules' && file !== '.git' && file !== 'dist') {
                searchAndReplace(fullPath);
            }
        } else if (fullPath.endsWith('.tsx') || fullPath.endsWith('.ts')) {
            let content = fs.readFileSync(fullPath, 'utf8');
            let updated = false;

            // Replace standard instantiations
            const replace1 = /new GoogleGenAI\(\{ apiKey: process\.env\.GEMINI_API_KEY \}\)/g;
            if (replace1.test(content)) {
                content = content.replace(replace1, 'new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } })');
                updated = true;
            }

            const replace2 = /new GoogleGenAI\(\{ apiKey: process\.env\.GEMINI_API_KEY \|\| '' \}\)/g;
            if (replace2.test(content)) {
                content = content.replace(replace2, 'new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } })');
                updated = true;
            }

            const replace3 = /new GoogleGenAI\(\{ apiKey \}\)/g;
            if (replace3.test(content)) {
                content = content.replace(replace3, 'new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } })');
                updated = true;
            }

            if (updated) {
                fs.writeFileSync(fullPath, content, 'utf8');
                console.log(`Updated ${fullPath}`);
            }
        }
    }
}

searchAndReplace(directory);
