import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  ReduceMotion,
  useAnimatedReaction,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { Sky } from '@/components/sky';
import { colors, MAX_TEXT_SCALE, MAX_TITLE_SCALE } from '@/constants/theme';
import { breathTiming, type Phase, PHASES, phaseStep } from '@/lib/breath';
import { useBreathCues } from '@/lib/feedback';
import { getScene } from '@/lib/scenes';
import { useSettings } from '@/lib/settings';

type Status = 'ready' | 'running' | 'paused' | 'done';

const PROMPTS: Record<Phase, { title: string; hint: string }> = {
  inhale: { title: 'Breathe in', hint: 'Slowly, through your nose' },
  hold: { title: 'Hold', hint: 'Just for a moment' },
  exhale: { title: 'Blow out', hint: 'Slowly, through your mouth' },
  holdOut: { title: 'Hold', hint: 'Rest before the next breath' },
};

const READY_DELAY_MS = 1800;

export default function Breathe() {
  const { width, height } = useWindowDimensions();
  const settings = useSettings();
  const scene = getScene(useLocalSearchParams<{ scene?: string }>().scene);
  const promptFor = (p: Phase) => ({ title: PROMPTS[p].title, hint: scene.hints[p] ?? PROMPTS[p].hint });
  // Fixed for the life of the screen so timing can't shift mid-session.
  const [session] = useState(() => ({
    breaths: settings.breaths,
    ...breathTiming({
      inhale: settings.inhale * 1000,
      hold: settings.hold * 1000,
      exhale: settings.exhale * 1000,
      holdOut: settings.holdOut * 1000,
    }),
  }));
  const cues = useBreathCues(settings);
  const reduceMotion = useReducedMotion();

  const elapsed = useSharedValue(0);
  const fresh = useSharedValue(1);
  const [status, setStatus] = useState<Status>('ready');
  const [phase, setPhase] = useState<Phase>('inhale');
  const [breath, setBreath] = useState(0);

  // Animate from wherever `elapsed` is (or `from`) to the end of the session.
  const play = useCallback(
    (from?: number) => {
      const { breaths, total } = session;
      scheduleOnUI(() => {
        'worklet';
        if (from !== undefined) elapsed.value = from;
        // `elapsed` is the session clock, not decoration. Reanimated's default (ReduceMotion.System)
        // would jump it straight to the end when Reduce Motion is on; scenes damp their own motion.
        elapsed.value = withTiming(breaths, {
          duration: (breaths - elapsed.value) * total,
          easing: Easing.linear,
          reduceMotion: ReduceMotion.Never,
        });
      });
    },
    [session, elapsed],
  );

  const begin = useCallback(() => {
    setBreath(0);
    setPhase('inhale');
    setStatus('running');
    cues.cue('inhale');
    AccessibilityInfo.announceForAccessibility(PROMPTS.inhale.title);
    play(0);
  }, [cues, play]);

  const pause = useCallback(() => {
    cancelAnimation(elapsed);
    cues.silence();
    setStatus('paused');
  }, [elapsed, cues]);

  const resume = useCallback(() => {
    setStatus('running');
    play();
  }, [play]);

  const onStep = useCallback(
    (step: number) => {
      const b = Math.floor(step / PHASES.length);
      setBreath(b);
      if (b >= session.breaths) {
        setStatus('done');
        cues.cue('done');
        AccessibilityInfo.announceForAccessibility('All done. Great breathing!');
        return;
      }
      const p = PHASES[step % PHASES.length];
      setPhase(p);
      if (p === 'inhale' || p === 'exhale') cues.cue(p);
      AccessibilityInfo.announceForAccessibility(PROMPTS[p].title);
    },
    [session, cues],
  );

  useAnimatedReaction(
    () => phaseStep(elapsed.value, session),
    (step, prev) => {
      // Only forward progress counts; resetting for "again" moves backwards and is ignored.
      if (prev === null || step <= prev) return;
      if (step % 4 === 2) fresh.value = 0;
      scheduleOnRN(onStep, step);
    },
  );

  // Short settle-in before the first breath.
  useEffect(() => {
    if (status !== 'ready') return;
    const t = setTimeout(begin, READY_DELAY_MS);
    return () => clearTimeout(t);
  }, [status, begin]);

  // Pause when the app leaves the foreground.
  useEffect(() => {
    if (status !== 'running') return;
    const sub = AppState.addEventListener('change', (s) => s !== 'active' && pause());
    return () => sub.remove();
  }, [status, pause]);

  useEffect(() => () => cancelAnimation(elapsed), [elapsed]);

  const onScreenPress = () => {
    if (status === 'running') pause();
    else if (status === 'paused') resume();
  };

  const prompt =
    status === 'ready'
      ? { title: 'Get comfy', hint: 'Sit tall and relax your shoulders' }
      : status === 'paused'
        ? { title: 'Paused', hint: 'Tap anywhere to keep going' }
        : status === 'done'
          ? null
          : promptFor(phase);

  const canPause = status === 'running' || status === 'paused';

  return (
    // The escape gesture (VoiceOver two-finger scrub) does what the close button does.
    <View style={styles.root} onAccessibilityEscape={() => router.back()}>
      {/* Illustrations, so Smart Invert should leave them alone. */}
      <View style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors>
        <Sky />
        <scene.Visual
          width={width}
          height={height}
          elapsed={elapsed}
          fresh={fresh}
          timing={session}
          breaths={session.breaths}
          reduceMotion={reduceMotion}
        />
      </View>
      {/* Tap-anywhere-to-pause sits behind the controls as a sibling, not around them: a Pressable
          is a single accessibility element, so wrapping the controls hid them from VoiceOver.
          Non-interactive overlay content uses pointerEvents="none" so taps on it still reach this. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onScreenPress}
        disabled={!canPause}
        accessibilityRole="button"
        accessibilityLabel={status === 'paused' ? 'Keep going' : 'Pause'}
        accessibilityElementsHidden={!canPause}
        importantForAccessibility={canPause ? 'auto' : 'no-hide-descendants'}
      />
      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <View style={styles.top} pointerEvents="box-none">
          <Pressable
            onPress={() => router.back()}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Stop and go home"
            hitSlop={12}
          >
            <Text style={styles.closeText} maxFontSizeMultiplier={MAX_TITLE_SCALE}>✕</Text>
          </Pressable>
          <View
            style={styles.dots}
            pointerEvents="none"
            accessible
            accessibilityLabel={`Breath ${Math.min(breath + 1, session.breaths)} of ${session.breaths}`}
          >
            {Array.from({ length: session.breaths }, (_, i) => (
              <View key={i} style={[styles.dot, i < breath && styles.dotFull]} />
            ))}
          </View>
          <View style={styles.close} />
        </View>

        {status === 'done' && (
          <Animated.View entering={FadeIn.duration(400)} style={styles.center} pointerEvents="box-none">
            <View style={[styles.card, styles.doneCard]}>
              <Text style={styles.doneTitle} maxFontSizeMultiplier={MAX_TITLE_SCALE}>You did it!</Text>
              <Text style={styles.hint} maxFontSizeMultiplier={MAX_TEXT_SCALE}>
                {scene.done(session.breaths)}
                {'\n'}How does your body feel?
              </Text>
              <View style={styles.doneButtons}>
                <Pressable style={[styles.button, styles.secondary]} onPress={() => router.back()} accessibilityRole="button">
                  <Text style={[styles.buttonText, styles.secondaryText]} maxFontSizeMultiplier={MAX_TEXT_SCALE}>Home</Text>
                </Pressable>
                <Pressable style={styles.button} onPress={begin} accessibilityRole="button">
                  <Text style={styles.buttonText} maxFontSizeMultiplier={MAX_TEXT_SCALE}>Again</Text>
                </Pressable>
              </View>
            </View>
          </Animated.View>
        )}

        {prompt && (
          <View style={styles.bottom} pointerEvents="none">
            <Animated.View
              key={`${status}-${phase}`}
              entering={FadeIn.duration(350)}
              style={styles.card}
              accessible
              accessibilityLabel={`${prompt.title}. ${prompt.hint}`}
            >
              <Text style={styles.title} maxFontSizeMultiplier={MAX_TITLE_SCALE}>{prompt.title}</Text>
              <Text style={styles.hint} maxFontSizeMultiplier={MAX_TEXT_SCALE}>{prompt.hint}</Text>
            </Animated.View>
          </View>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  overlay: { flex: 1, paddingHorizontal: 20 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 22, color: colors.ink, fontWeight: '700' },
  dots: { flexDirection: 'row', gap: 8, flexShrink: 1, flexWrap: 'wrap', justifyContent: 'center' },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.dotEmpty,
    borderWidth: 1,
    borderColor: colors.dotOutline,
  },
  dotFull: { backgroundColor: colors.dotFull, borderColor: colors.dotFull },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  bottom: { marginTop: 'auto', alignItems: 'center', paddingBottom: 32 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 24,
    paddingVertical: 18,
    paddingHorizontal: 28,
    alignItems: 'center',
    minWidth: 240,
    gap: 4,
  },
  title: { fontSize: 32, fontWeight: '800', color: colors.ink },
  hint: { fontSize: 18, color: colors.inkSoft, textAlign: 'center', lineHeight: 25 },
  doneCard: { gap: 10, paddingVertical: 28 },
  doneTitle: { fontSize: 36, fontWeight: '800', color: colors.ink },
  // Wraps so the buttons stack instead of overflowing at the largest text sizes.
  doneButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 8 },
  button: {
    backgroundColor: colors.button,
    borderWidth: 2,
    borderColor: colors.button,
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 28,
  },
  buttonText: { color: colors.buttonText, fontSize: 19, fontWeight: '800' },
  secondary: { backgroundColor: '#FFFFFF' },
  secondaryText: { color: colors.button },
});
