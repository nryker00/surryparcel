import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { NOTE_TAGS, type ParcelNote } from "@/lib/notes";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function EditNote({ note }: { note: ParcelNote }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState(note.body);
  const [tags, setTags] = useState(note.tags);
  const save = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("parcel_notes")
        .update({ body: body.trim(), tags })
        .eq("id", note.id).select("id").single();
      if (error) throw error;
      if (!data) throw new Error("This note is no longer available.");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notes"] });
      setOpen(false);
      toast.success("Note updated");
    },
    onError: () => toast.error("Couldn't update this note. Check your connection and try again."),
  });

  return <>
    <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Edit note" title="Edit note"
      onClick={() => { setBody(note.body); setTags([...note.tags]); setOpen(true); }}>
      <Pencil className="h-3.5 w-3.5" />
    </Button>
    <Dialog open={open} onOpenChange={(value) => { if (!save.isPending) setOpen(value); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Edit note — <span className="font-mono">{note.parcel_id}</span></DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (body.trim() || tags.length) save.mutate(); }}>
          <Textarea aria-label="Note text" value={body} onChange={(e) => setBody(e.target.value)} rows={5} disabled={save.isPending} />
          <div className="flex flex-wrap gap-1.5">
            {NOTE_TAGS.map((tag) => <Button key={tag} type="button" size="sm"
              variant={tags.includes(tag) ? "default" : "outline"} aria-pressed={tags.includes(tag)} disabled={save.isPending}
              onClick={() => setTags((values) => values.includes(tag) ? values.filter((v) => v !== tag) : [...values, tag])}>{tag}</Button>)}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || (!body.trim() && !tags.length)}>
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save changes
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}