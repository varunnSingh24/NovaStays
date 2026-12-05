import { Body, Button, Column, Container, Head, Heading, Hr, Html, Preview, Row, Section, Text } from "@react-email/components";
import type { EmailContent } from "@/features/notifications/templates";
import { formatINR } from "@/lib/money";
import { TAGLINE } from "@/lib/brand";
import { theme } from "@/styles/theme.generated";

/**
 * One quiet layout for every message, in the site's theme (urban-nova-theme.css,
 * via the generated values). Email clients rarely load web fonts, so each
 * family falls back to the theme's own fallbacks (Georgia, system sans, monospace).
 */
const c = theme.colours;
const serif = theme.fonts.display;
const sans = theme.fonts.body;
const mono = theme.fonts.label;

export function BookingEmail({ content, business }: { content: EmailContent; business: { name: string } }) {
  const { heading, paragraphs, details, lines, totalPaise, cta, preview } = content;
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: c.base, color: c.text, fontFamily: sans, margin: 0, padding: "32px 0" }}>
        <Container style={{ maxWidth: 560, padding: "0 24px" }}>
          <Text style={{ fontFamily: serif, fontSize: 17, letterSpacing: "0.28em", textTransform: "uppercase", margin: "0 0 4px" }}>{business.name}</Text>
          <Text style={{ fontFamily: serif, fontSize: 15, color: c.muted, margin: "0 0 32px" }}>{TAGLINE}</Text>
          <Heading as="h1" style={{ fontFamily: serif, fontWeight: 400, fontSize: 32, lineHeight: "38px", margin: "0 0 24px" }}>
            {heading}
          </Heading>
          {paragraphs.map((p, i) => (
            <Text key={i} style={{ fontSize: 15, lineHeight: "24px", color: c.textSoft, margin: "0 0 14px" }}>
              {p}
            </Text>
          ))}

          {details.length ? (
            <Section style={{ borderTop: `1px solid ${c.baseLine}`, marginTop: 24, paddingTop: 12 }}>
              {details.map(([k, v]) => (
                <Row key={k}>
                  <Column style={{ width: "34%", verticalAlign: "top" }}>
                    <Text style={label}>{k}</Text>
                  </Column>
                  <Column style={{ verticalAlign: "top" }}>
                    <Text style={{ fontSize: 14, lineHeight: "20px", margin: "6px 0" }}>{v}</Text>
                  </Column>
                </Row>
              ))}
            </Section>
          ) : null}

          {lines?.length ? (
            <Section style={{ borderTop: `1px solid ${c.baseLine}`, marginTop: 16, paddingTop: 12 }}>
              {lines.map((l, i) => (
                <Row key={i}>
                  <Column>
                    <Text style={{ fontSize: 13, margin: "4px 0", color: l.kind === "CGST" || l.kind === "SGST" ? c.muted : c.textSoft }}>{l.label}</Text>
                  </Column>
                  <Column align="right">
                    <Text style={{ fontSize: 13, margin: "4px 0", fontVariantNumeric: "tabular-nums" }}>{l.totalPaise < 0 ? `−${formatINR(-l.totalPaise)}` : formatINR(l.totalPaise)}</Text>
                  </Column>
                </Row>
              ))}
              {totalPaise != null ? (
                <Row style={{ borderTop: `1px solid ${c.baseLine}` }}>
                  <Column>
                    <Text style={{ ...label, margin: "10px 0" }}>Paid</Text>
                  </Column>
                  <Column align="right">
                    <Text style={{ fontFamily: serif, fontSize: 22, margin: "8px 0", fontVariantNumeric: "tabular-nums" }}>{formatINR(totalPaise)}</Text>
                  </Column>
                </Row>
              ) : null}
            </Section>
          ) : null}

          {cta ? (
            <Section style={{ marginTop: 28 }}>
              <Button href={cta.href} style={{ backgroundColor: c.accent, color: c.baseRaised, fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", padding: "14px 24px" }}>
                {cta.label}
              </Button>
            </Section>
          ) : null}

          <Hr style={{ borderColor: c.baseLine, margin: "40px 0 16px" }} />
          <Text style={{ fontSize: 12, color: c.muted, margin: 0 }}>{business.name}</Text>
        </Container>
      </Body>
    </Html>
  );
}

const label = { fontFamily: mono, fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase" as const, color: c.muted, margin: "6px 0" };
