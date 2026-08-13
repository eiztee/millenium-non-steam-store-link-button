const MILLENNIUM_IS_CLIENT_MODULE = true, pluginName = "non-steam-store-link";

function InitializePlugins() {
    var pluginList, settingsStores;
    let IPCEnum;
    (pluginList = window.PLUGIN_LIST || (window.PLUGIN_LIST = {}))[pluginName] ||
        (pluginList[pluginName] = {});
    (settingsStores =
        window.MILLENNIUM_PLUGIN_SETTINGS_STORE || (window.MILLENNIUM_PLUGIN_SETTINGS_STORE = {}))[pluginName] ||
        (settingsStores[pluginName] = {});
    window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS || (window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS = {});
    (function (e) {
        e[(e.CallServerMethod = 0)] = "CallServerMethod";
    })(IPCEnum || (IPCEnum = {}));

    let settings = window.MILLENNIUM_PLUGIN_SETTINGS_STORE[pluginName];
    let ipcChannel = `Millennium.Internal.IPC.[${pluginName}]`;

    const typeMap = {
        DropDown: ["string", "number", "boolean"],
        NumberTextInput: ["number"],
        StringTextInput: ["string"],
        FloatTextInput: ["number"],
        CheckBox: ["boolean"],
        NumberSlider: ["number"],
        FloatSlider: ["number"],
    };

    function updateServerSetting(plugin, name, value) {
        return MILLENNIUM_BACKEND_IPC.postMessage(IPCEnum.CallServerMethod, {
            pluginName: plugin,
            methodName: "__builtins__.__update_settings_value__",
            argumentList: { name, value },
        });
    }

    settings.ignoreProxyFlag = false;

    (async function () {
        while (typeof MainWindowBrowserManager === "undefined") await new Promise((res) => setTimeout(res, 0));
        MainWindowBrowserManager?.m_browser?.on("message", (channel, payload) => {
            if (channel !== ipcChannel) return;
            const { name, value } = JSON.parse(payload);
            settings.ignoreProxyFlag = true;
            settings.settingsStore[name] = value;
            updateServerSetting(pluginName, name, value);
            settings.ignoreProxyFlag = false;
        });
    })();

    const makeSettingsProxy = (obj) =>
        new Proxy(obj, {
            set(target, key, value) {
                if (!(key in target)) throw new TypeError(`Property ${String(key)} does not exist on plugin settings`);
                const allowedTypes = typeMap[target[key].type];
                const range = target[key]?.range;
                if (allowedTypes.includes("number") && typeof value === "number") {
                    if (range) value = Math.max(range[0], Math.min(range[1], value));
                    if (!value) value = 0;
                }
                if (!allowedTypes.includes(typeof value)) {
                    throw new TypeError(`Expected ${allowedTypes.join(" or ")}, got ${typeof value}`);
                }
                target[key].value = value;
                (function (name, value) {
                    if (!settings.ignoreProxyFlag) {
                        updateServerSetting(pluginName, name, value);
                        if (typeof MainWindowBrowserManager !== "undefined") {
                            MainWindowBrowserManager?.m_browser?.PostMessage(ipcChannel, JSON.stringify({ name, value }));
                        }
                    }
                })(String(key), value);
                return true;
            },
            get: (target, key) =>
                key === "__raw_get_internals__" ? target : key in target ? target[key].value : undefined,
        });

    settings.DefinePluginSetting = makeSettingsProxy;
    settings.settingsStore = makeSettingsProxy({});
}
InitializePlugins();

const __call_server_method__ = (methodName, argumentList) =>
    Millennium.callServerMethod(pluginName, methodName, argumentList);

function __wrapped_callable__(name) {
    return name.startsWith("webkit:")
        ? MILLENNIUM_API.callable(
              (n, a) => MILLENNIUM_API.__INTERNAL_CALL_WEBKIT_METHOD__(pluginName, n, a),
              name.replace(/^webkit:/, "")
          )
        : MILLENNIUM_API.callable(__call_server_method__, name);
}

let PluginEntryPointMain = function () {
    return (function (exports, jsxFactory, MillenniumAPI, ReactDOM) {
        "use strict";

        // ---- logger -----------------------------------------------------------
        const logger = new (class {
            #css = "background: transparent;";
            #name;
            constructor(name) {
                this.#name = name;
            }
            get #badge() {
                const hex = (16777215 & [...this.#name].reduce((h, c) => (h << 5) - h + c.charCodeAt(0), 0))
                    .toString(16)
                    .padStart(6, "0");
                const [r, g, b] = hex.match(/.{2}/g).map((c) => parseInt(c, 16));
                return `background: #${hex}; color: ${0.2126 * r + 0.7152 * g + 0.0722 * b > 128 ? "black" : "white"};`;
            }
            #print(fn, ...args) {
                fn(`%c ${this.#name} %c`, this.#badge, this.#css, ...args);
            }
            debug(...a) {
                this.#print(console.debug, ...a);
            }
            info(...a) {
                this.#print(console.info, ...a);
            }
        })("Non-Steam Store Link");

        // ---- Steam internals --------------------------------------------------
        let Steam;
        (function (S) {
            const PopupManager = (S.PopupManager = Reflect.get(globalThis, "g_PopupManager"));
            const DesktopWindowName = (S.DesktopWindowName = "SP Desktop_uid0");
            const GamepadWindowName = (S.GamepadWindowName = "SP BPM_uid0");

            Object.defineProperty(S, "MainPopup", {
                get: () =>
                    S.UIStore.MainInstanceUIMode === 7
                        ? PopupManager.GetExistingPopup(DesktopWindowName)
                        : S.UIStore.MainInstanceUIMode === 4
                        ? PopupManager.GetExistingPopup(GamepadWindowName)
                        : undefined,
            });

            Object.defineProperty(S, "MainWindowBrowserManager", {
                get: () => Reflect.get(globalThis, "MainWindowBrowserManager"),
                enumerable: true,
                configurable: true,
            });

            S.UIMode = (function (m) {
                m[(m.Unknown = -1)] = "Unknown";
                m[(m.Gamepad = 4)] = "Gamepad";
                m[(m.Desktop = 7)] = "Desktop";
                return m;
            })({});

            S.UIStore = Reflect.get(globalThis, "SteamUIStore");
            S.AppStore = Reflect.get(globalThis, "appStore");
            S.CollectionStore = Reflect.get(globalThis, "collectionStore");
            S.InstallFolder = Reflect.get(window, "SteamClient")?.InstallFolder;
        })(Steam || (Steam = {}));

        // ---- location watcher --------------------------------------------------
        const LOCATION_WATCHER_STATE = Symbol.for("steambrew-utils.location-watcher.state");

        function watchLocation(getLocation, onChange) {
            (Reflect.has(globalThis, LOCATION_WATCHER_STATE) ||
                Reflect.set(globalThis, LOCATION_WATCHER_STATE, { polls: new Set(), timer: undefined }));
            const state = Reflect.get(globalThis, LOCATION_WATCHER_STATE);

            let last;
            let abortController;
            async function poll() {
                const current = getLocation();
                if (!current) return;
                if (last?.pathname === current.pathname && last?.search === current.search && last?.hash === current.hash) return;
                last = { ...current };
                abortController?.abort();
                abortController = new AbortController();
                await onChange(
                    { pathname: current.pathname, search: current.search, hash: current.hash },
                    abortController.signal
                );
            }

            state.polls.add(poll);
            if (state.timer === undefined) {
                state.timer = setInterval(() => {
                    for (const p of state.polls) p();
                }, 1000);
            }
            poll();

            return () => {
                state.polls.delete(poll);
                if (state.polls.size === 0) {
                    clearInterval(state.timer);
                    state.timer = undefined;
                }
            };
        }

        const POPUP_CLEANUPS = Symbol.for("steambrew-utils.popup.on-close-set");

        function renderIntoElement(reactElement, tag = "div") {
            const container = document.createElement(tag);
            container.style.order = "9999";
            ReactDOM.createRoot(container).render(reactElement);
            return container;
        }

        // ---- UI module references ----------------------------------------------
        const gameStatClasses = MillenniumAPI.findClassModule((m) => m.GameStat);
        const tooltipComponent = MillenniumAPI.findModuleDetailsByExport(
            (m) =>
                m?.toString?.()?.includes("divProps") &&
                m?.toString?.()?.includes("tooltipProps") &&
                m?.toString?.()?.includes("toolTipContent") &&
                m?.toString?.()?.includes("tool-tip-source")
        )?.[1];

        // ---- plugin logic ------------------------------------------------------
        const NON_STEAM_APPID_THRESHOLD = 2147483648; // 2^31 — Steam's non-Steam-shortcut appid range

        async function openMatchedAppPage(appName) {
            const searchUrl = `https://store.steampowered.com/search/?term=${encodeURIComponent(appName)}`;
            let targetUrl = searchUrl;

            // Fetch the search page HTML and extract the link for the top search result directly
            try {
                const response = await fetch(searchUrl);
                if (response.ok) {
                    const html = await response.text();
                    const parser = new DOMParser();
                    const doc = parser.parseFromString(html, "text/html");
                    const firstResult = doc.querySelector("a.search_result_row, .search_result_row");
                    const href = firstResult?.getAttribute("href");
                    if (href) {
                        targetUrl = href;
                    }
                }
            } catch (err) {
                logger.debug(`Failed to fetch top search result link for '${appName}'`, err);
            }

            if (typeof window.SteamClient?.URL?.ExecuteSteamURL === "function") {
                try {
                    console.warn(`[NSSL] Opening top match '${targetUrl}' via SteamClient.URL.ExecuteSteamURL`);
                    window.SteamClient.URL.ExecuteSteamURL(`steam://openurl/${targetUrl}`);
                    return;
                } catch (err) {
                    logger.debug(`ExecuteSteamURL failed for '${targetUrl}'`, err);
                }
            }

            if (typeof window.SteamClient?.System?.OpenInSystemBrowser === "function") {
                try {
                    window.SteamClient.System.OpenInSystemBrowser(targetUrl);
                    return;
                } catch (err) {
                    logger.debug(`OpenInSystemBrowser threw for '${targetUrl}'`, err);
                }
            }
            window.open(targetUrl, "_blank");
        }

        function StoreLinkChip({ appName }) {
            const chip = jsxFactory.jsxs("div", {
                "data-nssl-store-link": true,
                onClick: () => openMatchedAppPage(appName),
                className: `${gameStatClasses.GameStat} ${gameStatClasses.LastPlayed} Panel`,
                style: { cursor: "pointer", order: 9999 },
                children: [
                    jsxFactory.jsx("div", {
                        className: `${gameStatClasses.GameStatIcon} ${gameStatClasses.PlaytimeIcon}`,
                        children: jsxFactory.jsx(MillenniumAPI.IconsModule.ShoppingCart, {}),
                    }),
                    jsxFactory.jsxs("div", {
                        className: gameStatClasses.GameStatRight,
                        children: [
                            jsxFactory.jsx("div", { className: gameStatClasses.PlayBarLabel, children: "Store Page" }),
                            jsxFactory.jsx("div", {
                                className: `${gameStatClasses.PlayBarDetailLabel} ${gameStatClasses.LastPlayedInfo}`,
                                children: "Find on Steam",
                            }),
                        ],
                    }),
                ],
            });

            return tooltipComponent
                ? jsxFactory.jsx(tooltipComponent, {
                      toolTipContent: `View Steam Store page for "${appName}"`,
                      children: chip,
                  })
                : chip;
        }

        async function injectStoreButton(popupWindow, appName) {
            logger.debug(`Adding store-search chip for non-Steam shortcut '${appName}'`, { window: popupWindow });

            const containers = await MillenniumAPI.Millennium.findElement(
                popupWindow.document,
                `.${gameStatClasses.GameStatsSection}`,
                5000
            );

            for (const container of containers) {
                const rendered = renderIntoElement(jsxFactory.jsx(StoreLinkChip, { appName }));
                rendered.style.order = "9999";

                const existing = container.querySelector("[data-nssl-store-link]");
                if (existing) {
                    const wrapper = existing.parentElement === container ? existing : existing.parentElement;
                    wrapper?.remove();
                }
                container.appendChild(rendered);
            }
        }

        async function handleAppRoute(popupWindow, appId) {
            if (appId < NON_STEAM_APPID_THRESHOLD) return; // only non-Steam shortcuts

            const overview = Steam.AppStore?.GetAppOverviewByAppID?.(appId);
            if (!overview) {
                logger.debug(`No app overview found for ${appId}`);
                return;
            }

            const appName = overview.display_name || overview.sort_as || "this game";
            injectStoreButton(popupWindow, appName);
        }

        // ---- lifecycle wiring --------------------------------------------------
        exports.default = async function () {
            (function watchPopups(handlePopup) {
                async function onPopup(popup) {
                    let kind = "unknown";
                    if (popup.window?.name.startsWith("SP Desktop_")) kind = "desktop";
                    else if (popup.window?.name.startsWith("SP BPM_")) kind = "gamepad";
                    else if (popup.window?.name.startsWith("PopupWindow_")) kind = "modal";
                    else if (popup.window?.name.startsWith("contextmenu_")) kind = "contextmenu";

                    const cleanups = new Set();
                    Reflect.set(popup, POPUP_CLEANUPS, cleanups);

                    const cleanup = await handlePopup(popup, kind);
                    if (cleanup) cleanups.add(cleanup);
                }

                const desktopPopup = Steam.PopupManager.GetExistingPopup(Steam.DesktopWindowName);
                if (desktopPopup) onPopup(desktopPopup);

                const gamepadPopup = Steam.PopupManager.GetExistingPopup(Steam.GamepadWindowName);
                if (gamepadPopup) onPopup(gamepadPopup);

                const { Unregister: unregisterCreated } = Steam.PopupManager.AddPopupCreatedCallback(onPopup);
                const { Unregister: unregisterDestroyed } = Steam.PopupManager.AddPopupDestroyedCallback(function (popup) {
                    const cleanups = Reflect.get(popup, POPUP_CLEANUPS);
                    if (cleanups) for (const cleanup of cleanups) cleanup();
                    Reflect.deleteProperty(popup, POPUP_CLEANUPS);
                });
            })((popup, kind) => {
                if (kind !== "desktop" && kind !== "gamepad") return;

                return watchLocation(
                    () =>
                        kind === "desktop"
                            ? Steam.MainWindowBrowserManager?.m_lastLocation
                            : popup.window?.opener?.location,
                    async ({ pathname }) => {
                        const cleanPath = pathname.replace("/routes", "");
                        if (cleanPath.startsWith("/library/app/")) {
                            const appId = Number(cleanPath.split("/")[3]);
                            handleAppRoute(popup.window, appId);
                        }
                    }
                );
            });
        };

        exports.logger = logger;
        Object.defineProperty(exports, "__esModule", { value: true });
        return exports;
    })({}, SP_JSX_FACTORY, window.MILLENNIUM_API, window.SP_REACTDOM);
};

function ExecutePluginModule() {
    let settings = window.MILLENNIUM_PLUGIN_SETTINGS_STORE[pluginName];
    settings.OnPluginConfigChange = function (name, methodName, value) {
        if (name in settings.settingsStore) {
            settings.ignoreProxyFlag = true;
            settings.settingsStore[name] = value;
            settings.ignoreProxyFlag = false;
        }
    };

    MILLENNIUM_BACKEND_IPC.postMessage(0, {
        pluginName,
        methodName: "__builtins__.__millennium_plugin_settings_parser__",
    }).then(async (response) => {
        if (typeof response.returnValue === "string") {
            settings.ignoreProxyFlag = true;
            settings.settingsStore = settings.DefinePluginSetting(
                Object.fromEntries(JSON.parse(atob(response.returnValue)).map((x) => [x.functionName, x]))
            );
            settings.ignoreProxyFlag = false;
        }

        let moduleExports = PluginEntryPointMain();
        Object.assign(window.PLUGIN_LIST[pluginName], {
            ...moduleExports,
            __millennium_internal_plugin_name_do_not_use_or_change__: pluginName,
        });

        let sidebarPanel = await moduleExports.default();
        if (sidebarPanel && sidebarPanel.title !== undefined && sidebarPanel.icon !== undefined && sidebarPanel.content !== undefined) {
            window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS[pluginName] = sidebarPanel;
            MILLENNIUM_BACKEND_IPC.postMessage(1, { pluginName });
        } else {
            console.warn(
                `Plugin ${pluginName} does not contain proper SidebarNavigation props and therefor can't be mounted by Millennium. Please ensure it has a title, icon, and content.`
            );
        }
    });
}
ExecutePluginModule();