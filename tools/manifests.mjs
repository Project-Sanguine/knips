// Writes the manifests for the stores: node tools/manifests.mjs FOLDER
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
		permissions: [...all.permissions.filter((name) => name !== 'nativeMessaging'), 'clipboardWrite'],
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
		fs.writeFileSync(file, `${JSON.stringify(manifestFor(browser, JSON.parse(fs.readFileSync(file))), null, '\t')}\n`);
	}
}
