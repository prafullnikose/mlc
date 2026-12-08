import { useState, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme, webText } from "../../lib/theme";

type ConfirmProps = {
  visible: boolean;
  title: string;
  body?: string;
  cancelLabel?: string;
  confirmLabel: string;
  busyLabel?: string;
  busy?: boolean;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children?: ReactNode;
};

/** Centered confirmation dialog used for sign out, block, remove and similar actions. */
export function ConfirmDialog({
  visible,
  title,
  body,
  cancelLabel = "Cancel",
  confirmLabel,
  busyLabel,
  busy,
  danger,
  onCancel,
  onConfirm,
  children,
}: ConfirmProps) {
  const colors = useTheme();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!busy) {
          onCancel();
        }
      }}
    >
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!busy) {
              onCancel();
            }
          }}
        />
        <View
          accessibilityViewIsModal
          style={[styles.dialog, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <Text style={[styles.title, { color: colors.text }, webText]}>{title}</Text>
          {body ? <Text style={[styles.body, { color: colors.muted }, webText]}>{body}</Text> : null}
          {children}
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              disabled={busy}
              onPress={onCancel}
              style={styles.action}
            >
              <Text style={[styles.actionText, { color: colors.accent }]}>{cancelLabel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              disabled={busy}
              onPress={onConfirm}
              style={styles.action}
            >
              <Text
                style={[styles.actionText, { color: danger ? colors.danger : colors.accent }]}
              >
                {busy && busyLabel ? busyLabel : confirmLabel}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export type MenuItem = {
  label: string;
  onPress: () => void;
  danger?: boolean;
};

/** Three-dot button that opens a small popup menu in the top-right corner. */
export function OverflowMenu({ items }: { items: MenuItem[] }) {
  const colors = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="More options"
        hitSlop={8}
        onPress={() => setOpen(true)}
        style={styles.trigger}
      >
        <Text style={[styles.dots, { color: colors.text }]}>⋮</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setOpen(false)}>
          <View
            accessibilityViewIsModal
            style={[styles.menu, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            {items.map((item) => (
              <Pressable
                key={item.label}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={styles.menuItem}
                onPress={() => {
                  setOpen(false);
                  item.onPress();
                }}
              >
                <Text
                  style={[styles.menuText, { color: item.danger ? colors.danger : colors.text }]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  dialog: {
    width: "100%",
    maxWidth: 400,
    borderWidth: 1,
    borderRadius: 20,
    padding: 22,
    gap: 12,
    zIndex: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
  },
  body: {
    lineHeight: 22,
  },
  row: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 8,
  },
  action: {
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  actionText: {
    fontWeight: "700",
    fontSize: 15,
  },
  trigger: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  dots: {
    fontSize: 26,
    fontWeight: "700",
    lineHeight: 28,
  },
  menuBackdrop: {
    flex: 1,
    alignItems: "flex-end",
    paddingTop: 56,
    paddingRight: 12,
  },
  menu: {
    minWidth: 190,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 6,
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  menuItem: {
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  menuText: {
    fontSize: 16,
  },
});
