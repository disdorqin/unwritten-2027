# D-P04 — TLS aft boarding refit

Superseding **candidate** for the interior-only ship route from interiors-v1; does not replace the three facility candidates. Original cabin_props.glb remains unchanged.

The original aft hatch's 0.415m lower edge and 0.565m sill top, plus central latches and stencil, blocked upright boarding. A pure ramp would not provide adequate headroom. Reprofiled only the measured lower jamb/frame and associated lock hardware; original header retained. Original stencil relocated onto the independently hinged solid door. 7 source objects adapted; all 43,486 original source triangles preserved across body and leaf. Four added components: adapted body, hinged pressure leaf, real guarded apron and closing bulkhead. Original source/license remains ../NOTICE.md. This is an authored variant, not an unchanged upstream export.

Actual source interior ENH. Hinge -0.85/-7.31/0, open outward -90deg. Candidate apron extends from N=-10.24 to -7.14. Separate exact low structural triangle support. From apron E0/N-9.88 to E0.92/N4.53 pilot-side aisle: 15.33m; reverse separately probed, 30.66m total. 5070 floor probes, 5070 head-clearance probes, 3492 swept rays, 15 closed leaf blockers, no failures; max sampled step 6.01cm. Serialized floor support matches full mesh at 2535 points (max error <0.001mm). Open pose uses actual transformed door, not deleted mesh.

Reproduce:
- python tools/asset-pipeline/import-source/sky-space-tls-aft-refit.py
- python tools/asset-pipeline/import-source/sky-space-tls-interiors.py --boarding
- python tests/world-v4/space/verify-tls-boarding.py

Boundary: no exterior hull mapping/pressure seal, live hatch motion, player controller, seated pilot lease or actual docking permission. Requires canonical source/interior/exterior transform and A/B authority. Do not introduce teleport, alternate network domain, or reinterpret the tested apron as a confirmed physical station connection.
