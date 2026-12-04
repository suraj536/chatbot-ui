import { useTheme } from "next-themes"
import { FC, useEffect } from "react"

interface ThemeSwitcherProps {}

export const ThemeSwitcher: FC<ThemeSwitcherProps> = () => {
  const { setTheme, theme } = useTheme()

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("theme", "light")
    }
    if (theme !== "light") {
      setTheme("light")
    }
  }, [setTheme, theme])

  return null
}
