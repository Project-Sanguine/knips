// Writes the manifests for the stores: node tools/manifests.mjs FOLDER [release]
// Without "release" the name says that it is for trying things out, so that it is not mistaken for the real one.
// Everything else in the extension is the same for all browsers.
import fs from 'node:fs';
import path from 'node:path';

/**
 * The manifest for Chrome's store, which gives the extension its own id, or for Firefox. Without the
 * permission for the host program Obsidian saves the notes, and nobody has to install anything else.
 */
export function manifestFor(browser, { key, ...all }) {
	const manifest = {
		...all,
		// What people search for in the stores. The browser shows the short name where there is little room.
		name: 'knips: Web Clipper for Obsidian',
		short_name: 'knips',
		description: 'Save articles, selected text and available YouTube transcripts as Markdown notes in Obsidian. Preview and edit before saving.',
		permissions: all.permissions.filter((name) => name !== 'nativeMessaging'),
		options_ui: { page: 'options.html', open_in_tab: true },
		// Allows reader.wasm.
		content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'" },
	};
	if (browser === 'chrome') return manifest;
	// Firefox gives no access to a folder, which the import page needs without the host program.
	const { minimum_chrome_version, optional_host_permissions, ...rest } = manifest;
	return {
		...rest,
		// Firefox has no service workers for extensions.
		background: { scripts: [manifest.background.service_worker], type: 'module' },
		browser_specific_settings: {
			gecko: {
				id: '{0dc90022-917b-4e66-a2af-7b809438de0d}',
				strict_min_version: '140.0',
				data_collection_permissions: { required: ['browsingActivity', 'websiteContent'] },
			},
		},
	};
}

if (import.meta.main) {
	for (const browser of ['chrome', 'firefox']) {
		const file = path.join(process.argv[2], browser, 'manifest.json');
		const manifest = manifestFor(browser, JSON.parse(fs.readFileSync(file)));
		if (process.argv[3] !== 'release') manifest.name = 'knips (store test)';
		fs.writeFileSync(file, `${JSON.stringify(manifest, null, '\t')}\n`);
	}
}
