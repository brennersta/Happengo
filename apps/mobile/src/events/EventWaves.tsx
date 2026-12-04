import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";

export function EventWaves({ testID = "event-detail-waves" }: { testID?: string }) {
  const gradient = `event-wave-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg testID={testID} width="100%" height="100%" viewBox="0 0 480 120" preserveAspectRatio="xMidYMid slice" accessible={false}>
        <Defs>
          <LinearGradient id={gradient} x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#F4BEFF" stopOpacity={0.75} />
            <Stop offset="45%" stopColor="#FFD5E9" stopOpacity={0.46} />
            <Stop offset="100%" stopColor="#FFE0AA" stopOpacity={0.85} />
          </LinearGradient>
        </Defs>
        <Path d="M-16 82 C38 21 75 29 119 71 S188 114 229 66 S299 21 348 65 S425 101 496 23"
          fill="none" stroke={`url(#${gradient})`} strokeWidth={1.4} opacity={0.74} />
        <Path d="M-16 91 C40 38 78 38 121 77 S188 116 230 74 S301 28 350 71 S429 101 496 34"
          fill="none" stroke={`url(#${gradient})`} strokeWidth={1} opacity={0.57} />
        <Path d="M-16 101 C41 54 80 46 123 82 S189 117 232 82 S303 35 353 77 S433 101 496 45"
          fill="none" stroke={`url(#${gradient})`} strokeWidth={1} opacity={0.39} />
        <Path d="M-16 112 C42 70 82 54 125 87 S190 118 234 90 S305 42 356 83 S437 101 496 56"
          fill="none" stroke={`url(#${gradient})`} strokeWidth={0.9} opacity={0.24} />
        <Path d="M84 23v6m8-11v14m8-23v24m8-19v19m8-12v9m8-5v4 M330 24v4m8-11v14m8-20v23m8-29v32m8-23v22m8-14v11m8-7v4"
          fill="none" stroke="#FFF1E2" strokeWidth={2} strokeLinecap="round" opacity={0.22} />
      </Svg>
    </View>
  );
}
