import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { extname, relative, resolve, sep } from 'node:path';
import CleanCSS from 'clean-css';
import { minify as minifyHtml } from 'html-minifier-terser';
import { minify as minifyJavaScript } from 'terser';

const root = process.cwd();
const outputDirectory = resolve(root, 'dist');
const excludedDirectories = new Set([
    '.git',
    '.github',
    'dist',
    'node_modules'
]);
const excludedFiles = new Set([
    'build.mjs',
    'package-lock.json',
    'package.json',
    'README.md'
]);

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });

async function copySourceDirectory(sourceDirectory, destinationDirectory) {
    const entries = await readdir(sourceDirectory, { withFileTypes: true });

    for (const entry of entries) {
        const sourcePath = resolve(sourceDirectory, entry.name);
        const destinationPath = resolve(destinationDirectory, entry.name);
        const pathFromRoot = relative(root, sourcePath);

        if (
            pathFromRoot.split(sep).some(segment => excludedDirectories.has(segment)) ||
            excludedFiles.has(pathFromRoot)
        ) continue;

        if (entry.isDirectory()) {
            await mkdir(destinationPath, { recursive: true });
            await copySourceDirectory(sourcePath, destinationPath);
        } else if (entry.isFile()) {
            await copyFile(sourcePath, destinationPath);
        }
    }
}

await copySourceDirectory(root, outputDirectory);

const additionalErrorCodes = ['400', '401', '403', '500', '503'];
const notFoundPage = await readFile(resolve(outputDirectory, '404.html'), 'utf8');
for (const errorCode of additionalErrorCodes) {
    await writeFile(
        resolve(outputDirectory, `${errorCode}.html`),
        notFoundPage.replaceAll('404', errorCode)
    );
}

async function minifyDirectory(directory) {
    const entries = await readdir(directory, { withFileTypes: true });

    for (const entry of entries) {
        const filePath = resolve(directory, entry.name);
        if (entry.isDirectory()) {
            await minifyDirectory(filePath);
            continue;
        }

        const extension = extname(entry.name).toLowerCase();
        if (!['.html', '.js', '.css'].includes(extension)) continue;

        const source = await readFile(filePath, 'utf8');
        let minified;

        if (extension === '.html') {
            minified = await minifyHtml(source, {
                collapseWhitespace: true,
                minifyCSS: true,
                minifyJS: true,
                removeComments: true,
                removeRedundantAttributes: true,
                useShortDoctype: true
            });
        } else if (extension === '.js') {
            const result = await minifyJavaScript(source, {
                compress: true,
                format: { comments: false },
                mangle: true
            });
            if (typeof result.code !== 'string') {
                throw new Error('E901');
            }
            minified = result.code;
        } else {
            const result = new CleanCSS({ level: 1 }).minify(source);
            if (result.errors.length > 0) {
                throw new Error('E902');
            }
            minified = result.styles;
        }

        await writeFile(filePath, minified);
    }
}

await minifyDirectory(outputDirectory);

