import React from "react"
import fs from "fs"
import path from "path"
import { render } from "@testing-library/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { TextareaAutosize } from "@/components/ui/textarea-autosize"
import { ThemeSwitcher } from "@/components/utility/theme-switcher"

const mockSetTheme = jest.fn()

jest.mock("next-themes", () => ({
  useTheme: () => ({
    theme: "dark",
    setTheme: mockSetTheme
  })
}))

describe("Phase 5.6 Stage 1B — Shared Light-Mode Design Foundations", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
  })

  it("defines light-mode-only CSS tokens without a .dark override in app/[locale]/globals.css and enforces forced light theme in RootLayout", () => {
    const globalsCss = fs.readFileSync(
      path.join(process.cwd(), "app/[locale]/globals.css"),
      "utf8"
    )
    const rootLayout = fs.readFileSync(
      path.join(process.cwd(), "app/[locale]/layout.tsx"),
      "utf8"
    )

    expect(globalsCss).toContain("color-scheme: light;")
    expect(globalsCss).toContain("--background: 220 23.1% 97.5%;")
    expect(globalsCss).toContain("--card: 0 0% 100%;")
    expect(globalsCss).toContain("--foreground: 221.1 22.9% 16.3%;")
    expect(globalsCss).toContain("--brand-gold: 37.9 49.1% 54.5%;")
    expect(globalsCss).toContain("--brand-blue: 213.5 44.3% 50%;")
    expect(globalsCss).toContain("--brand-blue-strong: 213.6 47.6% 44.1%;")
    expect(globalsCss).not.toMatch(/^\s*\.dark\s*\{/m)

    expect(rootLayout).toContain('defaultTheme="light"')
    expect(rootLayout).toContain('forcedTheme="light"')
    expect(rootLayout).toContain("enableSystem={false}")
    expect(rootLayout).toContain('themeColor: "#F7F8FA"')
    expect(rootLayout).not.toContain('defaultTheme="dark"')
  })

  it("exposes light-mode Button and Badge variants with visible focus rings and without hover washout", () => {
    const { getByRole, getByText } = render(
      <div>
        <Button type="button" variant="default">
          Default Action
        </Button>
        <Button type="button" variant="accent">
          Gold Accent Action
        </Button>
        <Button type="button" variant="secondaryAccent">
          Blue Accent Action
        </Button>
        <Button type="button" variant="outline">
          Outline Action
        </Button>
        <Badge variant="gold">Gold Badge</Badge>
        <Badge variant="blue">Blue Badge</Badge>
      </div>
    )

    const defaultBtn = getByRole("button", { name: "Default Action" })
    const goldBtn = getByRole("button", { name: "Gold Accent Action" })
    const blueBtn = getByRole("button", { name: "Blue Accent Action" })
    const outlineBtn = getByRole("button", { name: "Outline Action" })

    for (const btn of [defaultBtn, goldBtn, blueBtn, outlineBtn]) {
      expect(btn.className).not.toContain("hover:opacity-50")
      expect(btn.className).toContain("focus-visible:ring-2")
    }

    expect(goldBtn.className).toContain("bg-brand-gold")
    expect(goldBtn.className).toContain("text-brand-gold-foreground")
    expect(blueBtn.className).toContain("bg-brand-blue-strong")
    expect(blueBtn.className).toContain("text-brand-blue-foreground")

    expect(getByText("Gold Badge").className).toContain("bg-brand-gold-subtle")
    expect(getByText("Blue Badge").className).toContain("bg-brand-blue-subtle")
  })

  it("standardizes white card surfaces, alert styling, and 1px border input/textarea controls", () => {
    const { getByPlaceholderText, getByRole, getByTestId } = render(
      <div>
        <Card data-testid="light-card">
          <CardHeader>
            <CardTitle>Light Card</CardTitle>
          </CardHeader>
          <CardContent>
            <Input placeholder="Standard input" />
            <Textarea placeholder="Standard textarea" />
            <TextareaAutosize
              value="Autosize value"
              onValueChange={jest.fn()}
              placeholder="Autosize textarea"
            />
          </CardContent>
        </Card>
        <Alert variant="destructive">
          <AlertTitle>Alert Title</AlertTitle>
          <AlertDescription>Alert body</AlertDescription>
        </Alert>
      </div>
    )

    const card = getByTestId("light-card")
    expect(card.className).toContain("bg-card")
    expect(card.className).toContain("shadow-surface")

    const input = getByPlaceholderText("Standard input")
    const textarea = getByPlaceholderText("Standard textarea")
    const autosize = getByPlaceholderText("Autosize textarea")

    for (const field of [input, textarea, autosize]) {
      expect(field.className).toContain("bg-card")
      expect(field.className).toContain("border-input")
      expect(field.className).not.toContain("border-2")
    }

    const alert = getByRole("alert")
    expect(alert.className).not.toContain("dark:")
  })

  it("forces light theme without rendering a dark-mode toggle in ThemeSwitcher", () => {
    const { container } = render(<ThemeSwitcher />)
    expect(container.firstChild).toBeNull()
    expect(mockSetTheme).toHaveBeenCalledWith("light")
    expect(localStorage.getItem("theme")).toBe("light")
  })
})
