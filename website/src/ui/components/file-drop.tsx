import { mdiCloudUploadOutline } from "@mdi/js";
import { useState } from "preact/hooks";
import { Icon } from "./icon";

/** Choose a file or drop one. It is read by this page and is not uploaded to a server. */
export function FileDrop({
  label,
  accept,
  onFile,
}: {
  label: string;
  /** File extensions, such as ".csv,.zip". */
  accept: string;
  onFile: (file: File) => void;
}) {
  const [isOver, setOver] = useState(false);
  const take = (files: FileList | null | undefined) => {
    const file = files?.[0];
    if (file) onFile(file);
  };
  return (
    <label
      class={`file-drop ${isOver ? "over" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        take(event.dataTransfer?.files);
      }}
    >
      <Icon path={mdiCloudUploadOutline} size={26} />
      <strong>{label}</strong>
      <span>Drop a file here, or click to choose one</span>
      <input
        type="file"
        class="visually-hidden"
        accept={accept}
        onChange={(event) => {
          take(event.currentTarget.files);
          event.currentTarget.value = ""; // Choosing the same file again should work.
        }}
      />
    </label>
  );
}
