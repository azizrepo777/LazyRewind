import { defineConfig } from "wxt";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  zip: { artifactTemplate: "lazy-rewind-{{packageVersion}}-{{browser}}.zip" },
  vite: () => ({ plugins: [tailwind()] }),
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: "LazyRewind",
    version: "1.0.0",
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            gecko: {
              id: "lazy-rewind@lazy.dev",
              strict_min_version: "140.0",
              data_collection_permissions: { required: ["none"] },
            },
          },
        }
      : { version_name: "1.0.0-beta.1" }),
    description:
      "Review, compare and recover local drafts on sites you choose.",
    commands: {
      _execute_action: { suggested_key: { default: "Alt+Shift+L" } },
      undo: {
        suggested_key: { default: "Alt+Shift+Z" },
        description: "Preview undo",
      },
      redo: {
        suggested_key: { default: "Alt+Shift+Y" },
        description: "Preview redo",
      },
    },
    incognito: "not_allowed",
    permissions: ["activeTab", "scripting", "alarms", "storage"],
    optional_host_permissions: ["https://*/*", "http://*/*"],
  }),
});
