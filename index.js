(function () {
  const { findByProps, findByStoreName } = vendetta.metro;
  const { after, before } = vendetta.patcher;
  const { findInReactTree } = vendetta.utils;
  const { showToast } = vendetta.ui.toasts;
  const { getAssetIDByName } = vendetta.ui.assets;
  const React = vendetta.metro.common.React;

  const LazyActionSheet = findByProps("openLazy", "hideActionSheet");
  const RestAPI = findByProps("getAPIBaseURL", "get");
  const ChannelStore = findByStoreName("ChannelStore");

  // v2 = DEBUG BUILD: shows a toast whenever a channel menu opens, so we can see what works.
  const DEBUG = true;


  let dumped = false;
  function nodeName(t) {
    if (!t) return "null";
    if (typeof t === "string") return t;
    return t.displayName || t.name || (t.type && (t.type.displayName || t.type.name)) || (t.render && t.render.name) || "anon";
  }
  function dumpTree(root) {
    const out = [];
    function walk(n, d) {
      if (out.length > 70 || d > 8 || n == null) return;
      if (Array.isArray(n)) { n.forEach(function (c) { walk(c, d); }); return; }
      if (typeof n !== "object" || !n.props) return;
      const keys = Object.keys(n.props).filter(function (k) { return k !== "children"; }).slice(0, 6).join(",");
      out.push(new Array(d + 1).join(" ") + nodeName(n.type) + "{" + keys + "}");
      walk(n.props.children, d + 1);
    }
    walk(root, 0);
    return out.join("\n");
  }

  const unpatches = [];
  const patched = new WeakSet();

  async function deleteChannel(channel) {
    try {
      await RestAPI.del({ url: "/channels/" + channel.id });
      showToast("Channel deleted: " + (channel.name ?? channel.id), getAssetIDByName("Check"));
    } catch (e) {
      showToast("Error: " + (e?.body?.message ?? e?.message ?? "missing permission"), getAssetIDByName("Small"));
    }
  }

  function isRow(n) {
    return n && typeof n === "object" && n.props && n.props.label && typeof n.props.onPress === "function";
  }

  function patchSheet(key, component) {
    component.then(function (instance) {
      if (!instance || patched.has(instance) || typeof instance.default !== "function") return;
      patched.add(instance);
      const unpatch = after("default", instance, function (args, res) {
        try {
          const props = (args && args[0]) || {};
          const channel =
            props.channel ||
            (props.data && props.data.channel) ||
            (props.channelId && ChannelStore.getChannel(props.channelId));
          if (!channel || !channel.id || props.message) return;

          const rows = findInReactTree(res, function (n) {
            return Array.isArray(n) && n.some(isRow);
          });
          const sample = rows && rows.find(isRow);

          if (DEBUG) {
            showToast("QDC key=" + key + " rows=" + !!rows, getAssetIDByName("Check"));
            console.log("[QuickDeleteChannel] key:", key, "propKeys:", Object.keys(props), "rows:", !!rows);
          }
          if (DEBUG && !dumped && (!rows || !sample)) {
            dumped = true;
            const text = "QDC DUMP key=" + key + "\nprops: " + Object.keys(props).join(",") + "\n" + dumpTree(res);
            let copied = false;
            try { vendetta.metro.common.clipboard.setString(text); copied = true; } catch (e) {}
            if (!copied) { try { findByProps("setString").setString(text); copied = true; } catch (e) {} }
            console.log(text);
            showToast(copied ? "QDC debug copied - paste it in chat" : "QDC debug in logs only", getAssetIDByName("Check"));
          }
          if (!rows || !sample) return;
          if (rows.some(function (r) { return r && r.key === "qdc-delete"; })) return;

          let icon = sample.props.icon;
          try {
            const id = getAssetIDByName("ic_message_delete") || getAssetIDByName("TrashIcon");
            if (icon && id) icon = React.cloneElement(icon, { source: id });
          } catch (e) {}

          rows.push(
            React.cloneElement(sample, {
              key: "qdc-delete",
              label: "Delete Channel",
              variant: "danger",
              icon: icon,
              onPress: function () {
                LazyActionSheet.hideActionSheet();
                deleteChannel(channel);
              },
            })
          );
        } catch (e) {
          console.log("[QuickDeleteChannel] error:", e);
        }
      });
      unpatches.push(unpatch);
    });
  }

  return {
    onLoad() {
      unpatches.push(
        before("openLazy", LazyActionSheet, function (args) {
          const component = args[0];
          const key = args[1];
          if (DEBUG) console.log("[QuickDeleteChannel] sheet key:", key);
          patchSheet(String(key), component);
        })
      );
    },
    onUnload() {
      unpatches.forEach(function (u) { try { u(); } catch (e) {} });
      unpatches.length = 0;
    },
  };
})();
