import { Body, Container, Head, Heading, Html, Link, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  parcelId?: string
  notes?: Array<{ body: string; tags?: string[] }>
  files?: Array<{ name: string; url: string }>
  expiresAt?: string
}

function ParcelExport({ parcelId, notes = [], files = [], expiresAt }: Props) {
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>Your saved parcel notes and files</Preview>
      <Body style={body}>
        <Container style={container}>
          <Text style={brand}>Surry County Tax Office</Text>
          <Heading>Parcel {parcelId || 'export'}</Heading>
          {notes.map((note, index) => (
            <Section key={index}>
              <Text style={noteBody}>{note.body}</Text>
              {note.tags?.length ? <Text>{note.tags.join(' · ')}</Text> : null}
            </Section>
          ))}
          {files.map((file, index) => (
            <Text key={index}><Link href={file.url} style={link}>{file.name}</Link></Text>
          ))}
          {files.length > 0 && expiresAt ? <Text>File downloads expire {expiresAt}.</Text> : null}
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: ParcelExport,
  subject: (data) => `Parcel ${data['parcelId'] || 'export'} — saved notes and files`,
  displayName: 'Parcel notes and files',
  previewData: {
    parcelId: 'Sample parcel',
    notes: [{ body: 'Example field note.', tags: ['Visited'] }],
    files: [],
  },
} satisfies TemplateEntry

const body = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif', color: '#25352d' }
const container = { padding: '28px 24px', maxWidth: '600px' }
const brand = { color: '#315742', fontWeight: 700 }
const link = { color: '#315742' }
const noteBody = { whiteSpace: 'pre-wrap' as const }