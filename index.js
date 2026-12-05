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
