// Chat delete aur document replace se pehle user ki confirmation lo.
// Dialog ke refs aur selected file ya chat se dono confirmations dikhao.
export default function ChatDialogs({ chat, files }) {
  const { deleting, deleteDialog, setDeleting, deleteChat, doc } = chat;
  const { confirm, setPending, pending, submitFile } = files;
  return (
    <>
      {/* Delete aur file replacement ke alag confirmation dialogs hain. */}
      <dialog
        className="confirm"
        ref={deleteDialog}
        aria-labelledby="delete-title"
        onClose={() => setDeleting(null)}
      >
        <h2 id="delete-title">Delete chat?</h2>
        <p>Delete “{deleting?.title}” and all its messages and files? This can’t be undone.</p>
        <div>
          <button onClick={() => deleteDialog.current.close()}>Cancel</button>
          <button className="primary" onClick={deleteChat}>
            Delete
          </button>
        </div>
      </dialog>
      <ReplaceDialog {...{ confirm, setPending, doc, pending, submitFile }} />
    </>
  );
}

// Nayi file confirm hone par hi upload shuru karo.
function ReplaceDialog({ confirm, setPending, doc, pending, submitFile }) {
  return (
    <dialog className="confirm" ref={confirm} onClose={() => setPending(null)} aria-labelledby="replace">
      <h2 id="replace">Replace document?</h2>
      <p>
        Replace {doc?.name} with {pending?.name}? Changing files clears messages in this chat only.
      </p>
      <div>
        <button onClick={() => confirm.current.close()}>Cancel</button>
        <button
          className="primary"
          onClick={() => {
            confirm.current.close();
            submitFile(pending);
          }}
        >
          Replace
        </button>
      </div>
    </dialog>
  );
}
