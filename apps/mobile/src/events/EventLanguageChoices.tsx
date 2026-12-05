import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { locales } from "@/i18n";
import { Chip } from "@/theme/ui";

export function EventLanguageChoices({ value, onChange }: { value: string[]; onChange: (languages: string[]) => void }) {
  const { t } = useTranslation();
  return <View style={styles.choices}>
    {locales.map((language) => {
      const selected = value.includes(language);
      return <Chip key={language} label={t(`profile.languages.${language}`)} selected={selected}
        onPress={() => onChange(selected ? value.filter((item) => item !== language) : [...value, language])} />;
    })}
  </View>;
}

const styles = StyleSheet.create({
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
