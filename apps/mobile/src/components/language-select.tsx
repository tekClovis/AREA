import {
  languageNames,
  tokens,
  type IconData,
  type Language,
} from '@area/shared';
import { useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { changeLanguage } from '../i18n.ts';
import { Icon } from './icon.tsx';
import { usePalette } from './use-palette.ts';

const languages = Object.entries(languageNames) as [Language, string][];

const ROW_HEIGHT = 44;
const LIST_PADDING = 4;
const LIST_HEIGHT = languages.length * ROW_HEIGHT + 2 * LIST_PADDING;

const selectorIcon: IconData = {
  viewBox: { width: 24, height: 24 },
  strokeWidth: 2,
  shapes: [{ kind: 'path', d: 'M8 9l4-4 4 4M8 15l4 4 4-4' }],
};
const checkIcon: IconData = {
  viewBox: { width: 24, height: 24 },
  strokeWidth: 2,
  shapes: [{ kind: 'path', d: 'M5 12l5 5L20 7' }],
};

// The web's language list: a pill with the current language that opens a floating list.
export function LanguageSelect() {
  const { t, i18n } = useTranslation();
  const palette = usePalette();
  const { height: windowHeight } = useWindowDimensions();
  const pill = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ left: 0, top: 0, minWidth: 0 });
  const current = i18n.language as Language;
  const label = {
    color: palette.ink,
    fontSize: tokens.font.size.body,
    fontWeight: String(tokens.font.weight.semibold) as '600',
  };

  function show(): void {
    pill.current?.measureInWindow((x, y, width, height) => {
      // Under the pill, or as low as the whole list still fits.
      const top = Math.min(y + height + 4, windowHeight - LIST_HEIGHT);
      setAnchor({ left: x, top, minWidth: width });
    });
    setOpen(true);
  }

  return (
    <>
      <Pressable
        ref={pill}
        accessibilityRole="combobox"
        accessibilityLabel={t('language.label')}
        accessibilityValue={{ text: languageNames[current] }}
        accessibilityState={{ expanded: open }}
        onPress={show}
        style={[styles.pill, { backgroundColor: palette.surface }]}
      >
        <Text style={label}>{languageNames[current]}</Text>
        <Icon icon={selectorIcon} height={18} color={palette.muted} />
      </Pressable>
      {/* A modal, so a tap anywhere else or Android's back button closes the list. */}
      <Modal
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        visible={open}
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          accessible={false}
          onPress={() => setOpen(false)}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t('language.label')}
          style={[styles.list, anchor, { backgroundColor: palette.surface }]}
        >
          {languages.map(([lang, name]) => {
            const checked = lang === current;
            return (
              <Pressable
                key={lang}
                accessibilityRole="radio"
                accessibilityLabel={name}
                accessibilityState={{ checked }}
                onPress={() => {
                  setOpen(false);
                  void changeLanguage(lang);
                }}
                style={styles.option}
              >
                <View style={styles.check}>
                  {checked && (
                    <Icon icon={checkIcon} height={16} color={palette.ink} />
                  )}
                </View>
                <Text style={label}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44,
    paddingHorizontal: 16,
    borderRadius: tokens.radius.pill,
  },
  list: {
    position: 'absolute',
    padding: LIST_PADDING,
    borderRadius: tokens.radius.card,
    elevation: 8,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: ROW_HEIGHT,
    paddingLeft: 12,
    paddingRight: 16,
  },
  check: { width: 16 },
});
