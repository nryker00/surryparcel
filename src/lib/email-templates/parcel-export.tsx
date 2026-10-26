import { Body, Container, Head, Heading, Hr, Html, Link, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Parcel {
  parcelId: string
  address?: string
  notes?: Array<{ body: string; tags?: string[] }>
  files?: Array<{ name: string; url: string }>
}

interface Props {
  parcels?: Parcel[]
  expiresAt?: string
}

function ParcelExport({ parcels = [], expiresAt }: Props) {
  const hasFiles = parcels.some((p) => p.files?.length)
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>Your saved parcel notes and files</Preview>
      <Body style={body}>
        <Container style={container}>
          <Text style={brand}>Surry County Tax Office</Text>
          <Heading style={h1}>Daily parcel digest</Heading>
          <Text>{parcels.length} parcel{parcels.length === 1 ? '' : 's'} with saved notes or files.</Text>
          {parcels.map((p, i) => (
            <Section key={i}>
              <Hr />
              <Heading as="h2" style={h2}>Parcel {p.parcelId}</Heading>
              {p.address ? <Text style={muted}>{p.address}</Text> : null}
              {(p.notes ?? []).map((note, j) => (
                <Section key={j}>
                  <Text style={noteBody}>{note.body}</Text>
                  {note.tags?.length ? <Text style={muted}>{note.tags.join(' · ')}</Text> : null}
                </Section>
              ))}
              {(p.files ?? []).map((file, j) => (
                <Text key={j}><Link href={file.url} style={link}>{file.name}</Link></Text>
              ))}
            </Section>
          ))}
          {hasFiles && expiresAt ? <Text style={muted}>File downloads expire {expiresAt}.</Text> : null}
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: ParcelExport,
  subject: (data) => `Daily parcel digest — ${(data['parcels'] as unknown[] | undefined)?.length ?? 0} parcel(s)`,
  displayName: 'Daily parcel digest',
  previewData: {
    parcels: [
      { parcelId: '498900549968', address: '123 Main St', notes: [{ body: 'Example field note.', tags: ['Visited'] }], files: [{ name: 'Photo 1', url: 'https://example.com' }] },
    ],
    expiresAt: 'in 24 hours',
  },
} satisfies TemplateEntry

const body = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif', color: '#25352d' }
const container = { padding: '28px 24px', maxWidth: '600px' }
const brand = { color: '#315742', fontWeight: 700 }
const h1 = { fontSize: '22px' }
const h2 = { fontSize: '16px', marginBottom: '4px' }
const muted = { color: '#6b7280', fontSize: '13px' }
const link = { color: '#315742' }
const noteBody = { whiteSpace: 'pre-wrap' as const }
