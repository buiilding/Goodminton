# Recorded motion attribution

The six motion JSON files listed in `catalog.json` are derived from MultiSenseBadminton by
Minwoo Seong and colleagues (2024):

- Dataset: https://doi.org/10.6084/m9.figshare.c.6725706.v1
- Part 2: https://springernature.figshare.com/articles/dataset/Data_Archive_Part_2/25383001
- Documentation: https://springernature.figshare.com/articles/dataset/Documentations/25383004
- Paper: https://doi.org/10.1038/s41597-024-03144-z
- Project: https://github.com/dailyminiii/MultiSenseBadminton

The Figshare article metadata licenses the source data under **CC0 1.0**:
https://creativecommons.org/publicdomain/zero/1.0/

Source members:
`Data Archive Part2/Sub09/2023-02-01_10-37-15_streamLog_badminton-wearables_Sub09.hdf5`.
`Data Archive Part2/Sub11/2023-02-02_10-42-36_streamLog_badminton-wearables_Sub11.hdf5`.
Annotations: `Documentations/Annotation Data File.xlsx`, Forehand Clear,
Sub09 stroke IDs 1, 2, 3, 46, 94 and Sub11 stroke ID 1, all Expert.

Changes: selected time intervals with padding; conversion from centimeters to
meters; proper yaw rotation and origin/floor normalization; timestamp-based
resampling to 96 Hz from approximately 62.5 Hz saved samples; positional
filtering; quaternion layout conversion and world composition; derived
velocities, support states, estimated phase events and future-search features.
Unfiltered resampled positions and source timestamps remain available.

No racket or shuttle movement is measured by these clips. Estimated phases and
ground/reference orientation are documented in each JSON. Video excerpts and
raw files are deliberately excluded from Git. See `docs/MOTION_LAB.md` for the
unresolved exact camera correspondence and processing/retargeting limitations.

This notice describes the dataset-derived assets only and does not change the
license of the surrounding game source.
