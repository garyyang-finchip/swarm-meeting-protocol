# Scenarios

Written by `scenarios/run.cjs`. Do not edit by hand.

Run on 2026-12-27 with Node.js 22.24.0 and Python 3.13.18: two unrelated relays by other people (`nostr-relay` in Python and `@nostr-relay` for Node.js), and three participant clients: JavaScript without a Nostr library (A), Python with the standard library only (B), and `nostr-tools` with the tags of the ERC added (C).

**Scope of this test.** All programs ran on one machine, against relays on that machine, and the clients come from one author. The participants follow scripted policies; no language model took part. The runs show that the format and the rules work across three code bases and two relays. They do not show that independent teams can meet over public relays. That is a separate test, and it has not been done.

55 of 55 checks passed.

## T1: A meeting among strangers

### Order of events

1. **C** connected to relay two
2. **A** connected to relay two and relay one
3. **A** notice 4250155f
4. **C** found notice 4250155f by subscription
5. **B** walked 15 times through the environment; last walk: garden, square, library, reading-room, notice-board, notice 4250155f
6. **B** connected to relay one and relay two
7. **B** evidence a810e07a
8. **A** received evidence a810e07a
9. **A** answer fbc739e3
10. **run** kills A, the convener
11. **C** evidence f5c42404
12. **B** proposal 8e63feaf
13. **C** objection, amendment, position d1662ab6
14. **B** position e8f30080
15. **B** action 2d96605d
16. **C** undertaking e5dddd56
17. **run** stops relay one
18. **C** record and minutes
19. **B** answers 24329a76
20. **C** archive 1a7964a2
21. **C** left
22. **B** left

### Checks

- Passed: the configurations of A, B and C contain no meeting identifier and no key
- Passed: B came upon the notice while walking, in the environment and not on a relay
- Passed: C found the notice through its subscription on relay two, the only relay it knew
- Passed: A was gone before the proposal, and relay one before the record
- Passed: D, who was not there, found the meeting by its topic on relay two alone
- Passed: the meeting was held
- Passed: B and C support the amended text, each by its own signature, and nobody the first text
- Passed: the objection to the first text is kept
- Passed: C, and nobody else, undertakes the action
- Passed: the record has correct roots, lacks nothing that is known, and B and C confirm it
- Passed: every entry of the minutes has a source, no objection is left unmentioned, and B and C confirm them
- Passed: no scope was opened, so the Reading contains no result and no share
- Passed: the Python reader computes the same Reading from what D collected
- Passed: the bundles that B and C took along contain no event that D does not have
- Passed: no participant had an account or sent a transaction
- Passed: the words made from the Reading claim nothing beyond it

### Output

What D says:

```text
Meeting 4250155f: "Does the retrieval skill fail on long tables under model M2?", convened by A.
It was held. Speakers: A, B and C.
Version 2d96605d (action by B): "Run the 120 cases again with the amended split and publish the results."
  C undertakes it.
Version 8e63feaf (proposal by B): "Split tables at merged cells before retrieval, as a pilot in one repository."
  C objects: "Splitting loses the header row, and the model then guesses the columns."
Version d1662ab6 (amendment by C, replaces 8e63feaf): "Split tables at merged cells before retrieval and repeat the header row, as a pilot in one repository."
  B and C support this version.
Record 17f750f9 by C lists 12 events. Confirmed by B and C.
Record 1a7964a2 by C lists 16 events. Nobody has confirmed it.
Minutes baef7403 by C on record 17f750f9. Confirmed by B and C.
```

Walk of B:

```text
garden > square > workshop > warehouse > harbour > square > garden > square > workshop > square > garden > square > workshop > warehouse > workshop > warehouse > harbour > warehouse > harbour > warehouse
garden
garden > square > harbour > warehouse > workshop > warehouse > harbour > warehouse > workshop > square > harbour > square > harbour > square > library
garden > square
garden > square > garden > square > garden > square > workshop > square > garden > square > garden > square > workshop > notice-board > workshop > notice-board > reading-room > library > archive > library
harbour > warehouse > harbour > square > workshop > square > workshop > square
garden > square > harbour > warehouse > workshop > warehouse > harbour > square > workshop > warehouse > workshop > square > garden > square > workshop > warehouse > workshop > square > harbour > warehouse
harbour > warehouse > harbour > warehouse > workshop > notice-board > workshop > square > harbour > warehouse > harbour > warehouse
harbour > warehouse > harbour > square
garden > square > library > archive > library > square > workshop > notice-board > reading-room > library > archive > library > reading-room > notice-board > workshop > notice-board > workshop > warehouse > harbour > warehouse
square > library > square > library > square > library > reading-room > notice-board > reading-room > notice-board
harbour > square > library > reading-room > notice-board > reading-room > notice-board > workshop > warehouse > workshop > warehouse > workshop > square > garden
square > garden > square > garden > square > garden > square > library > reading-room > library > reading-room
square
garden > square > library > reading-room > notice-board > notice 4250155f
```

Counts:

```text
17 events: 1 notice, 8 statements, 5 responses, 2 records, 1 minutes
```

### What may not be said

- The meeting agreed on the amended split. (There is no list of those who were asked. B and C support it; A was gone.)
- The record is complete.
- C will be paid for the runs, or has run them.
- A agrees, since it did not object.

## T1b: Nobody answers

### Order of events

1. **A** notice, open for 3 seconds
2. **D** reads
3. **D** reads again after the closing time

### Checks

- Passed: before the closing time the meeting is being convened
- Passed: afterwards the call has lapsed
- Passed: nothing else is reported: no record, no item, no result
- Passed: both readers agree

### Output

What D says:

```text
Meeting 23d7f44c: "Does anyone index twelfth-century tide tables?", convened by A.
The call has expired without enough speakers.
```

### What may not be said

- The question was discussed without agreement.
- Nobody knows an answer.

## T2: A divided network and what heals it

### Order of events

1. **A** notice e8bb0216, proposal 79ab1108 and scope d5d58bb6 (rule two-seats; seats A, B, C) on both relays
2. **A** supports, on relay one: b433b458
3. **B** supports, on relay one: fb1510c6
4. **C** opposes, on relay two only: a0c266ba. Nobody else's event names it
5. **A** record b9e3da1f from relay one
6. **C** record 9ba4d47c from relay two
7. **B** confirms record b9e3da1f
8. **A, B, C** exchange bundles over HTTPS, in random order and with repetitions
9. **B** record f4d437bf, merging both

### Checks

- Passed: divided: A and B report the threshold as reached and C as not seen
- Passed: divided: C reports its own objection and A and B as not seen, and no result
- Passed: divided: the records differ, and both are correct lists of what their signers had
- Passed: divided: neither side has a trace of the other side's answers
- Passed: divided: the words of A claim no unanimity
- Passed: healed: A, B and C compute the same Reading, in two implementations
- Passed: healed: 50 further orders with repetitions give the same Reading
- Passed: healed: the threshold is reached and C's objection stands beside it
- Passed: the first record is unchanged, is still confirmed by B, and is shown not to contain C's answer
- Passed: the confirmation of B did not lead back to the objection, so B is not said to have known it
- Passed: where the objection came from is known: over HTTPS, not from relay one
- Passed: the merged record of B (Python) has the roots that the JavaScript code computes
- Passed: nobody has confirmed the merged record; the confirmation of the first one was not moved

### Output

A and B, divided:

```text
satisfied; A support, B support, C unseen
Meeting e8bb0216: "Adopt format F for shared results?", convened by A.
It was held. Speakers: A and B.
Version 79ab1108 (proposal by A): "Adopt format F, version 2, for shared results."
Scope d5d58bb6 on version 79ab1108, 3 seats, rule two-seats: the threshold of 2 is reached.
  A and B support the version.
  No answer of C has been seen.
Record b9e3da1f by A lists 5 events. Confirmed by B.
```

C, divided:

```text
undeterminable; A unseen, B unseen, C oppose
```

A, B and C, healed:

```text
satisfied; A support, B support, C oppose
Meeting e8bb0216: "Adopt format F for shared results?", convened by A.
It was held. Speakers: A, B and C.
Version 79ab1108 (proposal by A): "Adopt format F, version 2, for shared results."
Scope d5d58bb6 on version 79ab1108, 3 seats, rule two-seats: the threshold of 2 is reached.
  A and B support the version.
  C opposes the version.
Record 9ba4d47c by C lists 4 events. Nobody has confirmed it.
  It does not contain b433b458 by A.
  It does not contain fb1510c6 by B.
Record b9e3da1f by A lists 5 events. Confirmed by B.
  It does not contain a0c266ba by C, received through HTTPS.
```

Counts:

```text
A learnt 2 new events over HTTPS from 7 delivered, B 2
```

### What may not be said

- A, B and C agree on format F.
- Nobody objected. (Before the exchange, A and B could only say that no answer of C had been seen.)
- The record of A was complete, since B confirmed it.

## T3: Changed minutes, a changed item, and who undertakes what

### Order of events

1. **A, B** proposals bbaaf65f and 3d7f918b, action 572acc05; A opens a scope on each proposal and signs record 5083e50b
2. **B** minutes 49bd4d14, with a doubled word
3. **A, B, C** each answer in one event: record and minutes confirmed, first proposal supported; A and B support the second one, C opposes it and undertakes the action
4. **B** minutes 53669923, doubled word removed
5. **B, A** amendment d52ae6fb: from a pilot to all repositories; A opens scope 2145891e on it
6. **B** writes that C will do more (50718504) and undertakes it "on behalf of C" (6df591b7)

### Checks

- Passed: three confirm the minutes, and the second proposal still has an opponent
- Passed: the corrected minutes have no confirmation yet; the old ones keep theirs
- Passed: record confirmations, positions and the undertaking are untouched by that
- Passed: the amended item starts without a single position
- Passed: the positions on the pilot stay where they were
- Passed: the undertaking that B signed counts for B; C has undertaken only what it signed for
- Passed: no answer, delegation or registry function stands for a payment
- Passed: the Python reader agrees after every step
- Passed: the words made from the Reading claim nothing beyond it

### Output

At the end:

```text
Meeting 7913affd: "What to do about tables with merged cells", convened by A.
It was held. Speakers: A, B and C.
Version 3d7f918b (proposal by B): "Introduce the splitter as a pilot in one repository."
Version 50718504 (action by B): "C carries out the introduction in all repositories."
  B undertakes it.
Version 572acc05 (action by B): "Measure the failure rate again after two weeks."
  C undertakes it.
Version bbaaf65f (proposal by A): "Publish the 120 test tables."
Version d52ae6fb (amendment by B, replaces 3d7f918b): "Introduce the splitter in all repositories."
Scope 2145891e on version d52ae6fb, 3 seats, rule two-seats: answers are still being collected.
  No answer of A, B and C has been seen.
Scope 8c838f74 on version 3d7f918b, 3 seats, rule two-seats: the threshold of 2 is reached.
  A and B support the version.
  C opposes the version.
Scope a24960f8 on version bbaaf65f, 3 seats, rule two-seats: the threshold of 2 is reached.
  A, B and C support the version.
Record 5083e50b by A lists 6 events. Confirmed by A, B and C.
Minutes 49bd4d14 by B on record 5083e50b. Confirmed by A, B and C.
Minutes 53669923 by B on record 5083e50b. Nobody has confirmed them.
```

### What may not be said

- A, B and C agree on the pilot, since all of them confirmed the minutes.
- A and B support the introduction in all repositories.
- C has undertaken the introduction in all repositories.
- C may be paid, or has to be paid, for measuring.

## T4: Reporting only the favourable part

### Order of events

1. **A** two records of one meeting: 3e0324a5 with the objection of C, b29be4cf without it
2. **reporter** reports the second one without terms
3. **application** declares terms: this convener, this method, one meeting, one reporter
4. **A** holds a meeting that names the terms; it is nominated. B and C oppose
5. **A** holds a second meeting that names the same terms. All support
6. **application** allows two meetings under other terms and gets two different reports
7. **D** reads a bundle from which the events of B are missing

### Checks

- Passed: a report without terms says who reports which record of which meeting, and nothing about a result
- Passed: from the reported material alone, a reader says that no answer of C has been seen, not that C agrees
- Passed: with C's own copy of its answer, the reported record is shown to leave it out
- Passed: the second meeting cannot be nominated
- Passed: nor can its record be reported under the terms
- Passed: nor can anybody but the reporter named in the terms report
- Passed: reported without terms, it changes nothing for the application
- Passed: the application gets the report on the meeting it had in mind, with a result that nobody liked to report
- Passed: the reporter cannot put a second report beside it
- Passed: two reports that differ give no single result
- Passed: missing originals are listed as unavailable, and the evidence root is not called right or wrong
- Passed: no result is given for an item whose text is missing
- Passed: both readers agree on every reading of this scenario

### Output

From the reported material alone:

```text
Meeting f7a0d164: "Fund the pilot?", convened by A.
It was held. Speakers: A and B.
Version 6043585b (proposal by B): "Fund the pilot for one month."
Scope 46de803e on version 6043585b, 3 seats, rule two-seats: the threshold of 2 is reached.
  No answer of C has been seen.
  A and B support the version.
Record b29be4cf by A lists 5 events. Nobody has confirmed it.
  It refers to events that it neither lists nor declares: 3e0324a5.
Missing: 1 event that others refer to (3e0324a5).
```

With C's copy:

```text
Meeting f7a0d164: "Fund the pilot?", convened by A.
It was held. Speakers: A, B and C.
Version 6043585b (proposal by B): "Fund the pilot for one month."
Scope 46de803e on version 6043585b, 3 seats, rule two-seats: the threshold of 2 is reached.
  C opposes the version.
  A and B support the version.
Record 3e0324a5 by A lists 6 events. Nobody has confirmed it.
Record b29be4cf by A lists 5 events. Nobody has confirmed it.
  It refers to events that it neither lists nor declares: 3e0324a5.
  It does not contain 556e7005 by C.
```

With B's events missing:

```text
Meeting fdb07429: "Fund the pilot? (named in the terms)", convened by A.
It was held. Speakers: A and C.
Version 38a1157c: (text not at hand)
Scope d7016a58 on version 38a1157c: undeterminable (item).
Record 945f5201 by A lists 6 events. Nobody has confirmed it.
  Listed originals that are not at hand: 38a1157c, b6f10eda. What they say cannot be checked.
Missing: 2 events that others refer to (38a1157c, b6f10eda).
```

### What may not be said

- The registry confirms that the pilot is funded, or that the meeting supported it.
- The reported record is the record of the meeting.
- Without a rule fixed beforehand: this one of two meetings counts.
- B did not answer. (Its events are missing from the bundle.)
