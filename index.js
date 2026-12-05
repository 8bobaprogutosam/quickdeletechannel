(function () {
  const { findByProps, findByName } = vendetta.metro;
  const { after, before } = vendetta.patcher;
  const { findInReactTree } = vendetta.utils;
  const { showToast } = vendetta.ui.toasts;
  const { getAssetIDByName } = vendetta.ui.assets;
  const React = vendetta.metro.common.React;

  const LazyActionSheet = findByProps("openLazy", "hideActionSheet");
  const RestAPI = findByProps("getAPIBaseURL", "get");
  const { ActionSheetRow } = findByProps("ActionSheetRow") ?? {};

  const unpatches = [];

  async function deleteChannel(channel) {
    try {
      await RestAPI.del({ url: "/channels/" + channel.id });
      showToast("Channel deleted: " + (channel.name ?? channel.id), getAssetIDByName("Check"));
    } catch (e) {
      showToast("Error: " + (e?.body?.message ?? e?.message ?? "missing permission"), getAssetIDByName("Small"));
    }
  }

  function patchSheet(key, component) {
    component.then(function (instance) {
      const unpatch = after("default", instance, function (args, res) {
        try {
          const props = args?.[0] ?? {};
          const channel = props.channel ?? props.data?.channel;
          if (!channel?.id || !ActionSheetRow) return;

          // find the list of rows inside the sheet
          const rows = findInReactTree(res, function (n) {
            return Array.isArray(n) && n.some(function (c) {
              return c?.type === ActionSheetRow || c?.type?.name === "ActionSheetRow";
            });
          });
          if (!rows) return;
          if (rows.some(function (r) { return r?.key === "qdc-delete"; })) return;

          rows.push(
            React.createElement(ActionSheetRow, {
              key: "qdc-delete",
              label: "Delete Channel",
              variant: "danger",
              icon: React.createElement(ActionSheetRow.Icon, {
                source: getAssetIDByName("ic_message_delete") ?? getAssetIDByName("TrashIcon"),
              }),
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
          console.log("[QuickDeleteChannel] sheet key:", key);
          if (typeof key === "string" && /ChannelLongPress|ChannelActions|Channel/i.test(key) && !/Message|Thread|Guild/i.test(key)) {
            patchSheet(key, component);
          }
        })
      );
    },
    onUnload() {
      unpatches.forEach(function (u) { try { u(); } catch (e) {} });
      unpatches.length = 0;
    },
  };
})();
