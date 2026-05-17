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

            const lines = content.split('\n');
            const newLines = lines.map(line => {
                 if (line.includes('throw new Error') && (line.includes('API Key') || line.includes('API_KEY') || line.includes('API key') || line.includes('GEMINI_API_KEY'))) {
                     if (line.trim().startsWith('if')) {
                         updated = true;
                         return `// ${line}`;
                     }
                     if (line.trim().startsWith('throw')) {
                         updated = true;
                         return `// ${line}`;
                     }
                 }
                 return line;
            });

            if (updated) {
                fs.writeFileSync(fullPath, newLines.join('\n'), 'utf8');
                console.log(`Updated ${fullPath}`);
            }
        }
    }
}

searchAndReplace(directory);
