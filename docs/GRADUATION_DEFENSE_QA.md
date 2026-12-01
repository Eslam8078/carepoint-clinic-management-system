# Carepoint — Graduation Defense Questions and Answers

Answers are deliberately scoped to the current repository. Do not claim multi-tenancy, regulatory certification or verified production payment behavior.

## Architecture and technology

1. **Why did you choose MERN?**  
   It allows the team to use JavaScript/TypeScript across the browser and API, while React supports component-based interfaces and MongoDB fits document-oriented records. The choice also keeps the application deployable as a modular monolith.

2. **Why MongoDB instead of a relational database?**  
   MongoDB offers flexible document structures for evolving clinical and profile data. It still requires explicit references, indexes and transactional boundaries; it is not automatically better for every healthcare workload.

3. **Why a modular monolith?**  
   It provides clear domain boundaries without the operational cost of distributed services. For a graduation project and current scale, one deployable API is easier to test and operate.

4. **What are the main system components?**  
   React/TypeScript client, Express/TypeScript API, MongoDB persistence and a Paymob hosted-checkout adapter.

5. **What is the difference between frontend and backend validation?**  
   Frontend validation improves usability. Backend validation is authoritative because clients can be modified or bypassed.

6. **Why TypeScript?**  
   It catches many structural mistakes during development and makes domain contracts easier to understand, although it does not replace runtime validation.

7. **Why use Mongoose?**  
   It provides schema definitions, model relationships, validation hooks and query APIs over MongoDB.

8. **What is a modular monolith?**  
   One deployable application divided into cohesive modules with explicit responsibilities and internal boundaries.

9. **Why not microservices?**  
   There is no demonstrated scale or team boundary requiring distributed deployment. Microservices would add network failure modes and operational complexity.

10. **What are the main limitations?**  
    The current release is single-clinic, timezone support is UTC-oriented, automated frontend/E2E coverage is incomplete and production operations are not verified.

## Authentication and security

11. **Authentication vs authorization?**  
    Authentication establishes who the user is. Authorization decides what that identity may access or change.

12. **What is JWT?**  
    A signed token carrying claims such as subject and role. The API verifies its signature and expiry; claims should not be trusted without validation.

13. **How are passwords stored?**  
    The code uses bcrypt hashing with 12 rounds. Plaintext passwords should never be stored or logged.

14. **What is RBAC?**  
    Role-based access control maps permissions to roles such as patient, doctor and admin.

15. **Is RBAC alone enough?**  
    No. Object-level checks are also needed, such as ensuring a patient owns an appointment or a doctor owns the clinical record.

16. **How do you prevent a patient from reading another patient's record?**  
    The query must include the authenticated patient's ID, not an ID supplied freely by the client. This must be tested for every list and detail route.

17. **How do you protect doctor records?**  
    Resolve the doctor's profile from the authenticated user and scope clinical operations to that doctor profile and authorized appointment.

18. **What is tenant isolation?**  
    Ensuring one clinic cannot access another clinic's data. The current codebase is single-clinic and does not yet prove tenant isolation.

19. **Can we call Carepoint a multi-tenant SaaS today?**  
    No. That requires clinic membership, tenant context on every request, tenant-scoped queries/indexes and cross-tenant tests.

20. **Why use rate limiting?**  
    It reduces abuse such as brute-force login and request floods. It should be combined with monitoring and account-aware throttling.

21. **What is CORS?**  
    A browser policy controlling which origins may read cross-origin responses. It is not authentication and does not stop direct API clients.

22. **Why Helmet?**  
    It sets security-related HTTP headers. It complements, but does not replace, authorization, validation or safe rendering.

23. **What is XSS?**  
    Cross-site scripting occurs when untrusted content executes as script in a user's browser. Output handling, safe rendering and content security policy help reduce risk.

24. **What is CSRF?**  
    Cross-site request forgery abuses ambient browser credentials. If authentication moves to cookies, appropriate SameSite and CSRF controls are required.

25. **Why is sessionStorage a concern?**  
    JavaScript running in the origin can read it, so an XSS vulnerability may expose tokens. Secure HTTP-only cookies are worth evaluating with CSRF defenses.

## Database and consistency

26. **What is an ObjectId reference?**  
    A stored identifier linking one document to another collection, such as an appointment to a patient and doctor.

27. **Why use indexes?**  
    Indexes speed up common filters and enforce uniqueness where configured, at the cost of storage and write overhead.

28. **What is a compound index?**  
    An index over multiple fields, useful when queries filter/sort on a combination such as doctor, appointment time and status.

29. **What is a MongoDB transaction?**  
    A group of database operations committed atomically or rolled back together, provided the deployment supports transactions.

30. **Why does MongoDB need a replica set for transactions?**  
    Multi-document transactions require a replica-set or sharded deployment; a standalone local server is not sufficient.

31. **How is double booking prevented?**  
    The service conditionally changes a slot from available to booked inside a transaction. Concurrent requests must be tested against a replica set.

32. **What happens if appointment creation fails after slot reservation?**  
    The transaction should abort, rolling back the slot change. This behavior needs integration tests against the configured database.

33. **Why preserve cancelled appointments?**  
    They provide history and traceability; the slot is released but the appointment record remains.

34. **How do you prevent duplicate invoices?**  
    The invoice model has a unique appointment relationship, so one appointment cannot have multiple invoices if the index is active.

35. **How do you prevent overpayment?**  
    Payment updates use conditional balance checks and transactional updates. Concurrent and duplicate callbacks still need acceptance tests.

## Clinical workflows

36. **Why link a medical record to an appointment?**  
    It provides provenance: the clinical note is associated with a specific visit, patient and doctor.

37. **How are prescriptions linked?**  
    A prescription references the medical record and includes structured medication instructions.

38. **How are lab orders represented?**  
    A lab order references a medical record and stores requested tests, status and result summary. Secure file storage is not yet complete.

39. **Why should medical data have stricter access controls?**  
    It is highly sensitive and disclosure can harm patients. Access should be limited to the patient and authorized care team/admin roles as policy permits.

40. **Is Carepoint a certified EHR?**  
    No certification is claimed. It is an educational project and needs independent privacy, security and clinical workflow review before real-world use.

## Payments

41. **Why use hosted checkout?**  
    Card data is handled by the provider, reducing the application's exposure to sensitive payment data.

42. **Can the frontend tell the backend that payment succeeded?**  
    No. The backend must verify the provider callback and reconcile it with the expected order and invoice.

43. **What is an HMAC?**  
    A keyed message authentication code used to verify that callback data was generated by a party holding the shared secret and was not modified.

44. **What is webhook idempotency?**  
    Processing the same event more than once has the same effect as processing it once. Payment state guards and unique identifiers help enforce this.

45. **What if Paymob sends the same callback twice?**  
    The handler should detect the already-paid attempt and avoid applying the invoice balance a second time. Duplicate callback tests are required.

46. **What if the amount or currency differs?**  
    Reject the callback and do not mutate invoice/payment state.

47. **Has the live Paymob flow been verified?**  
    Not in this audit. Merchant sandbox credentials and a reachable HTTPS callback endpoint were not provided.

## Testing and delivery

48. **What tests exist?**  
    The repository includes appointment service tests and Paymob provider signature tests. Broader API, UI and E2E coverage remains to be added.

49. **Why test unauthorized access?**  
    A feature may work for a valid user but still leak data to another user. Negative tests verify the security boundary.

50. **How would you test concurrent booking?**  
    Launch simultaneous requests for one slot against a replica-set test database and assert exactly one booking succeeds and one appointment owns the slot.

51. **Why use isolated test databases?**  
    Tests must not mutate production data and should be deterministic and repeatable.

52. **What is an integration test?**  
    It verifies multiple components working together, such as an API route, service, database model and transaction.

53. **What is an end-to-end test?**  
    It exercises a user journey through the actual UI and backend, for example patient booking followed by doctor completion.

54. **What does CI do?**  
    It automates checks such as dependency installation, build and tests on changes. A workflow file alone does not prove the latest pipeline passed.

55. **Did the build pass in this delivery?**  
    It was not verified because dependency installation was blocked by DNS/network access (`EAI_AGAIN` from `registry.npmjs.org`). We should report that honestly rather than invent a result.

56. **How would you scale the application?**  
    First measure bottlenecks, optimize indexes and pagination, add caching or background jobs where justified, and scale the modular API horizontally before considering service extraction.

57. **Why not add Kubernetes or Redis immediately?**  
    They add operational cost. Add infrastructure only when a measured requirement justifies it.

58. **What is the most important future improvement?**  
    Decide the tenancy scope. If SaaS is required, tenant isolation is a foundational security migration and must precede feature expansion.

59. **What did you learn from the project?**  
    Building screens is only one part; reliable workflows require authorization, data integrity, concurrency handling, tests and honest operational documentation.

60. **What would you improve with more time?**  
    Complete tenant-safe architecture, authentication lifecycle, timezone-aware scheduling, secure clinical file handling, E2E tests and operational readiness.
