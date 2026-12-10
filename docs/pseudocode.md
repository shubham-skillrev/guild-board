# Pseudocode: the guild's house style

Every read-only Boss Round stage (spot the bug, order the lines, fill the
blanks) and every quiz snippet is written in this style. The aim is to be
fair to every language: anyone who codes can read it, and nobody has to know
whether `min` exists in Python. The write stage is the exception: it runs
real JavaScript or Python against tests.

```
-- Many workers call take at the same time
function take(queue, lock)
  acquire lock
  while queue is empty
    wait on lock
  item = remove first from queue
  release lock
  return item
```

## Rules

| Thing | Write | Never |
|---|---|---|
| Blocks | Indentation, two spaces | Braces, colons, `end` |
| Assignment | `count = count + 1` | `←`, `:=`, `+=`, `++` |
| Comparison | `==`, `!=`, `<`, `>`, `<=`, `>=` | `===`, `≠`, `≤`, `≥` |
| Arithmetic | `+`, `-`, `*`, `/` | `−`, `×`, `÷`, `%` (write `remainder of a / b`) |
| Logic | `and`, `or`, `not` | `&&`, `\|\|`, `!` on its own |
| Functions | `function name(args)` and `return` | `def`, `fn`, arrow functions |
| Branches | `if` / `else if` / `else` | `elif`, ternaries |
| Loops | `while x`, `for each x in list`, `repeat n times` | `for (i = 0; …)`, `range()` |
| Comments | `-- like this`, on their own line | `#`, `//`, `/* */` |
| Fields | `bucket.tokens` | getters, methods |
| Values | `true`, `false`, `nothing`, numbers, `"text"` | `None`, `null`, `undefined` |

**Operations are words.** `push x onto stack`, `pop from stack`,
`top of stack`, `stack is empty`, `append x to list`,
`remove first from queue`, `length of list`, `acquire lock`,
`release lock`, `wait on lock`, `notify one waiter on lock`.

**Built-ins:** only `min`, `max` and `length`. Anything else is said in
words, or written as a function on the slide.

**No language-specific calls, ever:** no `popleft`, `splice`, `.map`,
`len()`, `console.log`, `print`.

## On a slide

- At most 12 lines (a bug stage's limit), no blank lines needed.
- Keep keywords out of comments: the screen highlights `if`, `while`,
  `for each` and `return`, and a comment should read as plain text.
- When an operation's meaning matters to the answer, say it in the cue or
  the notes once: *"wait on lock" releases the lock, sleeps until notified,
  then takes the lock back.*
- A fill-the-blank gap is `___`; its chips are pseudocode tokens (`min`,
  `max`, `-`, `+`, `*`, `=`), never one language's spelling.
- Plain ASCII operators only: anyone can read them, and nobody has to
  wonder what an arrow means.
- Plain-sentence stages (order the lines) need no code at all: steps in
  words, one per line.
- Learn links go to concept pages (Wikipedia, a language-neutral article),
  not one language's docs.
