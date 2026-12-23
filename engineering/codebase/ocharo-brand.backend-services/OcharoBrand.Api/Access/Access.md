# Access

*Last updated: 2026-12-23*

Organization access: the Identity BFF session check, its permissions and options.

Every write route declares its permission with `RequiresBrandPermission`; one that declares none needs `brand:approve`, so
a forgotten declaration fails closed. What can reach consumers needs `brand:approve`: publishing, saving or cancelling an
appearance, and approving a logo (`RequiresApprovalToApproveLogo`, since only the body tells it from a return to draft).

`BrandAccessMiddleware` admits to the private API only a session whose active organization is `Brand:OrganizationId`,
with a role there: reads need that membership, unsafe methods `brand:edit` and the permission their route declares. It
runs after routing and `UseIdentityBff`, which answers 401 without a session and checks `X-Csrf-Token`; public requests
and the session routes pass. Another organization and a missing permission answer 403, each named in `brandCode`.
