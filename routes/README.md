# Decision types

[Start](../README.md) · [Developer guide](../API.md)

AXIOMA reviews eight types of decision. Each type has two checks. `basis` asks whether the evidence supports the decision. `risk` asks whether there is a reason to stop.

| Type | Example | ID |
| --- | --- | --- |
| [Evidence](evidence-and-correction.md) | Two reports give different numbers. Which one should we rely on? | `route/evidence-and-correction` |
| [Access and approval](authority-and-proportion.md) | Who may approve access to the customer database, and for how long? | `route/authority-and-proportion` |
| [Disagreement](alliance-and-conflict.md) | Two teams disagree on the design. How can they keep working together? | `route/alliance-and-conflict` |
| [Intent](centre-and-motive.md) | The new version is smoother, but it no longer sounds like us. Should we keep it? | `route/centre-and-motive` |
| [Priorities and delivery](choose-and-complete.md) | We promised two features and only one can ship today. Which should we finish first? | `route/choose-and-complete` |
| [Handover](delegation-and-continuation.md) | The service has a new owner. Can they release it without my approval? | `route/delegation-and-continuation` |
| [Rules and processes](living-order.md) | Our approval process slows every release and people work around it. Should the rule change? | `route/living-order` |
| [Workload](resilience-and-return.md) | The team has worked overtime for two weeks. Can it keep this pace until launch? | `route/resilience-and-return` |
