import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';

import { BREATH_COUNTS, colors, MAX_TITLE_SCALE, PHASE_LIMITS, PRESETS, type PhaseDurations } from '@/constants/theme';
import { updateSettings, useSettings } from '@/lib/settings';

const PHASE_ROWS: { phase: keyof PhaseDurations; label: string; detail?: string }[] = [
  { phase: 'inhale', label: 'Breathe in' },
  { phase: 'hold', label: 'Hold', detail: 'after breathing in' },
  { phase: 'exhale', label: 'Blow out' },
  { phase: 'holdOut', label: 'Hold', detail: 'after blowing out' },
];

const PHASE_KEYS = PHASE_ROWS.map((r) => r.phase);

/** True at accessibility text sizes, where side-by-side rows no longer fit and controls stack instead. */
function useLargeText() {
  return useWindowDimensions().fontScale >= 1.5;
}

function formatDuration(seconds: number) {
  if (seconds < 60) return `${seconds} seconds`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes} min${rest ? ` ${rest} sec` : ''}`;
}

export default function SettingsScreen() {
  const settings = useSettings();
  const preset = PRESETS.find((p) => PHASE_KEYS.every((k) => p.durations[k] === settings[k]));
  const breathSeconds = PHASE_KEYS.reduce((sum, k) => sum + settings[k], 0);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Section title="Breaths per session">
        <Segmented
          options={BREATH_COUNTS.map((n) => ({ value: n, label: String(n) }))}
          value={settings.breaths}
          onChange={(breaths) => updateSettings({ breaths })}
        />
      </Section>

      <Section title="Breath timing">
        <Segmented
          options={[
            ...PRESETS.map((p) => ({ value: p.label, label: p.label })),
            ...(preset ? [] : [{ value: 'Custom', label: 'Custom' }]),
          ]}
          value={preset?.label ?? 'Custom'}
          onChange={(label) => {
            const match = PRESETS.find((p) => p.label === label);
            if (match) updateSettings(match.durations);
          }}
        />
        {PHASE_ROWS.map(({ phase, label, detail }) => (
          <Stepper
            key={phase}
            label={label}
            detail={detail}
            value={settings[phase]}
            {...PHASE_LIMITS[phase]}
            onChange={(seconds) => updateSettings({ [phase]: seconds })}
          />
        ))}
        <Text style={styles.hint}>
          One breath takes {breathSeconds} seconds. A session is about {formatDuration(breathSeconds * settings.breaths)}.
        </Text>
      </Section>

      <Section title="Feedback">
        <ToggleRow label="Sounds" value={settings.sound} onChange={(sound) => updateSettings({ sound })} />
        <ToggleRow label="Vibration" value={settings.haptics} onChange={(haptics) => updateSettings({ haptics })} />
      </Section>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: colors.button }} />
    </View>
  );
}

function Stepper({
  label,
  detail,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  detail?: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const large = useLargeText();
  const valueText = value === 0 ? 'Off' : `${value} sec`;
  const step = (delta: number) => onChange(Math.min(max, Math.max(min, value + delta)));
  return (
    <View
      style={[styles.row, large && styles.rowStacked]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={detail ? `${label} ${detail}` : label}
      accessibilityValue={{ text: valueText }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
    >
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {detail && <Text style={styles.rowDetail}>{detail}</Text>}
      </View>
      <View style={styles.stepper}>
        <StepButton symbol="−" disabled={value <= min} onPress={() => step(-1)} />
        <Text style={styles.stepValue}>{valueText}</Text>
        <StepButton symbol="+" disabled={value >= max} onPress={() => step(1)} />
      </View>
    </View>
  );
}

function StepButton({ symbol, disabled, onPress }: { symbol: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [styles.stepButton, pressed && styles.stepButtonPressed, disabled && styles.stepButtonDisabled]}
    >
      <Text style={styles.stepSymbol} maxFontSizeMultiplier={MAX_TITLE_SCALE}>
        {symbol}
      </Text>
    </Pressable>
  );
}

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const large = useLargeText();
  return (
    <View style={[styles.segmented, large && styles.segmentedStacked]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            style={[styles.segment, large && styles.segmentStacked, selected && styles.segmentSelected]}
            accessibilityRole="radio"
            // TalkBack reads radios by "checked"; VoiceOver's convention is "selected".
            accessibilityState={Platform.OS === 'android' ? { checked: selected } : { selected }}
          >
            <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F4F8FB' },
  content: { padding: 20, gap: 28 },
  section: { gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.inkSoft, textTransform: 'uppercase', letterSpacing: 0.5 },
  hint: { fontSize: 15, color: colors.inkSoft },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
  rowLabel: { fontSize: 17, color: colors.ink },
  rowText: { flexShrink: 1, gap: 2 },
  rowDetail: { fontSize: 13, color: colors.inkSoft },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // A minimum rather than a fixed size, so the button grows with the symbol at large text sizes.
  stepButton: {
    minWidth: 40,
    minHeight: 40,
    padding: 4,
    borderRadius: 999,
    backgroundColor: '#E3EAF0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepButtonPressed: { backgroundColor: '#CFD9E2' },
  stepButtonDisabled: { opacity: 0.35 },
  stepSymbol: { fontSize: 22, fontWeight: '600', color: colors.ink, lineHeight: 26 },
  stepValue: { fontSize: 17, fontWeight: '600', color: colors.ink, minWidth: 56, textAlign: 'center' },
  segmented: { flexDirection: 'row', backgroundColor: '#E3EAF0', borderRadius: 12, padding: 4, gap: 4 },
  segmentedStacked: { flexDirection: 'column' },
  segment: { flex: 1, paddingVertical: 12, borderRadius: 9, alignItems: 'center' },
  segmentStacked: { flex: 0 },
  segmentSelected: { backgroundColor: '#FFFFFF' },
  segmentText: { fontSize: 17, color: colors.inkSoft, fontWeight: '600' },
  segmentTextSelected: { color: colors.ink },
});
