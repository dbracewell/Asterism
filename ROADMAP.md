# Roadmap

These are the directions Asterism plans to go next. They have no dates and no
fixed order, and some may change after discussion. To say which matter to you,
or to suggest others, comment in
[Ideas](https://github.com/dbracewell/Asterism/discussions/categories/ideas).
[CONTRIBUTING.md](CONTRIBUTING.md) explains how to propose a change.

Changes that have shipped are in the [release notes](docs/release-notes.md).

## For people using Asterism

- **Sandboxed code execution.** Let the assistant run code it writes, such as a
  calculation, a data analysis or a check of a student's program, in an
  isolated sandbox that can't reach the server or other people's data.
- **The interface in other languages.** Today the interface is in US English
  only. Translations would make it usable by classes that work in other
  languages. The file search model is already multilingual.
- **Memory drawn from past chats.** Today a memory is saved only when the
  person saves it. Summaries of earlier chats in a project could carry context
  forward, kept separate for each person and project, and visible to the person
  they belong to.

## For people running Asterism

- **Postgres or MySQL.** Use a database server instead of SQLite, for larger
  or replicated deployments. Storage already sits behind an interface for this.
- **Object storage for files.** Keep uploaded and generated files in S3 or a
  compatible service instead of the container's volume.
- **Other vector stores.** Search files with a vector store other than the
  built-in LanceDB.
- **A GPU option in the one-command install.** The install script runs the
  published CPU image. Running on an NVIDIA GPU today means building from a
  checkout, as
  [Running on an NVIDIA GPU](docs/deployment.md#running-on-an-nvidia-gpu)
  describes.
