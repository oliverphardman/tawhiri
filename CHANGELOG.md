# Changelog

## [2.41.0](https://github.com/oliverphardman/tawhiri/compare/v2.40.0...v2.41.0) (2026-12-21)


### Features

* **web:** add an animated splash screen for the installed app ([09fa039](https://github.com/oliverphardman/tawhiri/commit/09fa039b91d58eda11634a75a42f5e2a484cde6c))
* **web:** animated splash screen and installed app polish ([#120](https://github.com/oliverphardman/tawhiri/issues/120)) ([062a171](https://github.com/oliverphardman/tawhiri/commit/062a17165e4b55b2029e312477e1aa073bbea4f3))
* **web:** make the installed app edge to edge, with shortcuts and screenshots ([bc92e1f](https://github.com/oliverphardman/tawhiri/commit/bc92e1f747ec7834b10782ae612d01c6b0c14ea0))

## [2.40.0](https://github.com/oliverphardman/tawhiri/compare/v2.39.2...v2.40.0) (2026-12-20)


### Features

* **api:** log request params, body and caller IP ([ca3efba](https://github.com/oliverphardman/tawhiri/commit/ca3efba4ca4a3748712d8e911b116a74f4fc44a4))
* **api:** log request params, body and caller IP ([#116](https://github.com/oliverphardman/tawhiri/issues/116)) ([cac16e1](https://github.com/oliverphardman/tawhiri/commit/cac16e1ac7ee3865c1bcf9812c70188a86722998))
* **assistant:** tell the planning assistant about the preset launch sites ([e096eba](https://github.com/oliverphardman/tawhiri/commit/e096ebaaeabe767cc725f73ddb4a01bc611ac165))


### Fixes

* **web:** fill the plan form from an assistant rule without an if and select the matching site ([99824b0](https://github.com/oliverphardman/tawhiri/commit/99824b0dd9aff6708115430376e68356965ae6f7))

## [2.39.2](https://github.com/oliverphardman/tawhiri/compare/v2.39.1...v2.39.2) (2026-12-20)


### Fixes

* **ci:** let the edge function hash the MCP smoke-test body ([aff5be9](https://github.com/oliverphardman/tawhiri/commit/aff5be9ff4df51ced65dc61d2e9443eb3ad9e9f6))
* **infra:** forward the Accept header to the API ([d433ee9](https://github.com/oliverphardman/tawhiri/commit/d433ee9f558d44cb7e45c22a756bd041b076f97a))
* **web:** restyle auto complete heading and help button, add placeholder ([28a839f](https://github.com/oliverphardman/tawhiri/commit/28a839f03d7c3bdb03640100936aec5d7e8403bd))

## [2.39.1](https://github.com/oliverphardman/tawhiri/compare/v2.39.0...v2.39.1) (2026-12-20)


### Fixes

* **infra:** cap the API function memory at the account limit ([9ed5ea8](https://github.com/oliverphardman/tawhiri/commit/9ed5ea8828f094afc295d3dbbbe4041c09a78062))

## [2.39.0](https://github.com/oliverphardman/tawhiri/compare/v2.38.0...v2.39.0) (2026-12-20)


### Features

* **api:** allow planning searches 55 seconds ([5704a69](https://github.com/oliverphardman/tawhiri/commit/5704a6956a930202b5e65b505019ad40fdd6e2fd))
* **infra:** double the API function memory ([ef5c394](https://github.com/oliverphardman/tawhiri/commit/ef5c394fce89786b00b1862e9565d8aa03235022))
* **web:** add an auto complete heading with a help caption ([3af5419](https://github.com/oliverphardman/tawhiri/commit/3af541935a89a97576d2782ac5ac41775bb7bc64))
* **web:** dismiss modals when clicking outside them ([6b382b8](https://github.com/oliverphardman/tawhiri/commit/6b382b8c529ce4fc28e166a0bd3f2c2b48213121))


### Fixes

* **web:** hide the eye button unless several flights are drawn ([36fcc5f](https://github.com/oliverphardman/tawhiri/commit/36fcc5fe16633d747443d39365413fca9bb0b85b))

## [2.38.0](https://github.com/oliverphardman/tawhiri/compare/v2.37.0...v2.38.0) (2026-12-20)


### Features

* agent discovery files, MCP docs and 404 fix ([#108](https://github.com/oliverphardman/tawhiri/issues/108)) ([0eca4a6](https://github.com/oliverphardman/tawhiri/commit/0eca4a634ea84ecfd123f605ad814c3e5ce52106))
* **web:** drag the payload along the path ([#110](https://github.com/oliverphardman/tawhiri/issues/110)) ([c58d4f2](https://github.com/oliverphardman/tawhiri/commit/c58d4f29f72bc77fdd7552cbbd0c022947ef73ad))
* **web:** fade deselected paths less and allow a 14 day window ([#109](https://github.com/oliverphardman/tawhiri/issues/109)) ([73c1511](https://github.com/oliverphardman/tawhiri/commit/73c1511c2cb377a69dc0321daeb7e193e9d97ffa))

## [2.37.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.36.0...v2.37.0) (2026-12-20)


### Features

* add MCP server ([#97](https://github.com/oliverphardman/tawhiri-batch/issues/97)) ([d384ced](https://github.com/oliverphardman/tawhiri-batch/commit/d384ced9567f1ab42baaee107c776145119cb533))
* **api:** step the solver no further than the trajectory interval ([#105](https://github.com/oliverphardman/tawhiri-batch/issues/105)) ([8af51c8](https://github.com/oliverphardman/tawhiri-batch/commit/8af51c832bed170cea5276ad2db02701650886bc))

## [2.36.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.35.0...v2.36.0) (2026-12-20)


### Features

* raise the plan result limit to 200 and warn on truncation ([#95](https://github.com/oliverphardman/tawhiri-batch/issues/95)) ([b95a779](https://github.com/oliverphardman/tawhiri-batch/commit/b95a77909650fbfdc8534abb13814a7b3d0bd5e6))

## [2.35.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.34.0...v2.35.0) (2026-12-20)


### Features

* **web:** dim the map around the cursor while picking a point ([#91](https://github.com/oliverphardman/tawhiri-batch/issues/91)) ([cc48fdd](https://github.com/oliverphardman/tawhiri-batch/commit/cc48fdd06ecea63ca2b15e3e548be8432fb6c763))
* **web:** hide notification types and count flight warnings ([#94](https://github.com/oliverphardman/tawhiri-batch/issues/94)) ([fc2f756](https://github.com/oliverphardman/tawhiri-batch/commit/fc2f7564f83b0f5141ad0d2c4e1e11e138ad1857))
* **web:** make the mobile panel drag fluidly ([#93](https://github.com/oliverphardman/tawhiri-batch/issues/93)) ([864d4e4](https://github.com/oliverphardman/tawhiri-batch/commit/864d4e483ae2a6c9a2f6e3d39f467cdff1844e74))

## [2.34.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.33.0...v2.34.0) (2026-12-20)


### Features

* **web:** sort the flight list ([#89](https://github.com/oliverphardman/tawhiri-batch/issues/89)) ([c12a1c3](https://github.com/oliverphardman/tawhiri-batch/commit/c12a1c310e8462b628f48a138e64edd0d407616f))

## [2.33.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.32.0...v2.33.0) (2026-12-20)


### Features

* **api:** test a then condition at the launch or landing point ([#87](https://github.com/oliverphardman/tawhiri-batch/issues/87)) ([daa3fc6](https://github.com/oliverphardman/tawhiri-batch/commit/daa3fc609d4bd699d6d3dbf039f727028fbc6b39))

## [2.32.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.31.1...v2.32.0) (2026-12-19)


### Features

* **web:** fade other flights and add a button to hide them ([#84](https://github.com/oliverphardman/tawhiri-batch/issues/84)) ([b19abb2](https://github.com/oliverphardman/tawhiri-batch/commit/b19abb24630298e17a0ca5fc06fe035ee8c35130))

## [2.31.1](https://github.com/oliverphardman/tawhiri-batch/compare/v2.31.0...v2.31.1) (2026-12-19)


### Fixes

* **web:** avoid green path colours on the map ([#82](https://github.com/oliverphardman/tawhiri-batch/issues/82)) ([a7aeeea](https://github.com/oliverphardman/tawhiri-batch/commit/a7aeeea746c811f26fb98596ef9f0cbdcc65ffa5))

## [2.31.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.30.0...v2.31.0) (2026-12-19)


### Features

* **web:** dim the run button when running would change nothing ([72bafb0](https://github.com/oliverphardman/tawhiri-batch/commit/72bafb05a9f53dca199c86a746e874378849885d))
* **web:** make warnings dismissible ([5ca14d1](https://github.com/oliverphardman/tawhiri-batch/commit/5ca14d10b59dc5823ab758f44a064cf8a6dd40d1))

## [2.30.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.29.1...v2.30.0) (2026-12-19)


### Features

* **web:** limit date inputs to the next 14 days ([#79](https://github.com/oliverphardman/tawhiri-batch/issues/79)) ([e9d1fae](https://github.com/oliverphardman/tawhiri-batch/commit/e9d1fae36891d2047a4fe33506c1a9764e98ee01))

## [2.29.1](https://github.com/oliverphardman/tawhiri-batch/compare/v2.29.0...v2.29.1) (2026-12-19)


### Fixes

* **web:** only fill the fields the AI prompt mentions ([#77](https://github.com/oliverphardman/tawhiri-batch/issues/77)) ([35da771](https://github.com/oliverphardman/tawhiri-batch/commit/35da771a51d755a1d5b13031d9358a991f6a93fa))

## [2.29.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.28.0...v2.29.0) (2026-12-19)


### Features

* **web:** path animation, clear flights button and fixes ([#75](https://github.com/oliverphardman/tawhiri-batch/issues/75)) ([5d55e90](https://github.com/oliverphardman/tawhiri-batch/commit/5d55e9051f93866c33f71faa0ebc9239ac15875e))

## [2.28.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.27.5...v2.28.0) (2026-12-19)


### Features

* **web:** move the AI prompt into the Advanced tab ([#73](https://github.com/oliverphardman/tawhiri-batch/issues/73)) ([483a2b5](https://github.com/oliverphardman/tawhiri-batch/commit/483a2b525e8fcacd5d073a8797f263890db2fe82))

## [2.27.5](https://github.com/oliverphardman/tawhiri-batch/compare/v2.27.4...v2.27.5) (2026-12-19)


### Fixes

* **web:** credit the SondeHub predictor as an inspiration ([#71](https://github.com/oliverphardman/tawhiri-batch/issues/71)) ([2816908](https://github.com/oliverphardman/tawhiri-batch/commit/2816908e523b0c878caffcca7201d78ad30b795d))

## [2.27.4](https://github.com/oliverphardman/tawhiri-batch/compare/v2.27.3...v2.27.4) (2026-12-19)


### Fixes

* **infra:** let the API enable its Bedrock model through AWS Marketplace ([#68](https://github.com/oliverphardman/tawhiri-batch/issues/68)) ([0aa4ff6](https://github.com/oliverphardman/tawhiri-batch/commit/0aa4ff672a66c84be27c7e8b711f94669d7755f6))

## [2.27.3](https://github.com/oliverphardman/tawhiri-batch/compare/v2.27.2...v2.27.3) (2026-12-19)


### Fixes

* **api:** say why Bedrock refused the assistant ([#66](https://github.com/oliverphardman/tawhiri-batch/issues/66)) ([b9cec8a](https://github.com/oliverphardman/tawhiri-batch/commit/b9cec8a2a805c582eab45da209aa4fc576881ade))

## [2.27.2](https://github.com/oliverphardman/tawhiri-batch/compare/v2.27.1...v2.27.2) (2026-12-19)


### Fixes

* **api:** report a refusal from Bedrock as the assistant being unavailable ([#64](https://github.com/oliverphardman/tawhiri-batch/issues/64)) ([5e620f4](https://github.com/oliverphardman/tawhiri-batch/commit/5e620f4f5fca2c932c2aa156c8e12d5848f97a4a))

## [2.27.1](https://github.com/oliverphardman/tawhiri-batch/compare/v2.27.0...v2.27.1) (2026-12-19)


### Fixes

* **api:** omit unset fields from plan drafts ([#62](https://github.com/oliverphardman/tawhiri-batch/issues/62)) ([656295e](https://github.com/oliverphardman/tawhiri-batch/commit/656295efec7d24ea5af5cd051be4c55914f0ec8d))

## [2.27.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.26.0...v2.27.0) (2026-12-19)


### Features

* **web:** fill in the plan finder from a description with AI ([#60](https://github.com/oliverphardman/tawhiri-batch/issues/60)) ([ee38520](https://github.com/oliverphardman/tawhiri-batch/commit/ee3852053a21fd9893f7debd179955fbf4acec3e))

## [2.26.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.25.0...v2.26.0) (2026-12-19)


### Features

* **web:** link to the API documentation from the about dialog ([#58](https://github.com/oliverphardman/tawhiri-batch/issues/58)) ([c5c1c94](https://github.com/oliverphardman/tawhiri-batch/commit/c5c1c9489ca3655e6b04d754a5d0c83fcc98b4ac))

## [2.25.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.24.0...v2.25.0) (2026-12-19)


### Features

* **web:** make the mobile panel a draggable bottom sheet ([#56](https://github.com/oliverphardman/tawhiri-batch/issues/56)) ([22bd51c](https://github.com/oliverphardman/tawhiri-batch/commit/22bd51c0eb115af2e16ceefc0a202affcbdf0fb1))

## [2.24.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.23.0...v2.24.0) (2026-12-19)


### Features

* **planning:** swap the lakes and rivers proximity target for oceans ([111ab90](https://github.com/oliverphardman/tawhiri-batch/commit/111ab90a26206f706d5bf15735e18024145b5f14))
* **web:** show every flight's burst point, not only the selected one's ([dced85e](https://github.com/oliverphardman/tawhiri-batch/commit/dced85e53c2adc78c416e00fd5794f845a540891))

## [2.23.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.22.0...v2.23.0) (2026-12-19)


### Features

* **web:** add a theme option and drop Advanced from the options title ([1f6cf77](https://github.com/oliverphardman/tawhiri-batch/commit/1f6cf776d5904bcb24866d5146ad1d17456e9d9e))
* **web:** check every day by default and keep at least one chosen ([3fb63ba](https://github.com/oliverphardman/tawhiri-batch/commit/3fb63bac7857a0610fa8c8ecf8ebeeeab5b9356b))
* **web:** draw the paths back out when a new prediction starts ([44beab4](https://github.com/oliverphardman/tawhiri-batch/commit/44beab4a0a10273573f573faf39cb11db55214b5))
* **web:** focus the flight in the list when it is clicked on the map ([2b5a972](https://github.com/oliverphardman/tawhiri-batch/commit/2b5a972207be8344cda6f022d9219f931907f0d8))
* **web:** place pins only through Pick on map, one click at a time ([57b246c](https://github.com/oliverphardman/tawhiri-batch/commit/57b246c648beb48c02a9f2de19d01b6fd22fad9e))
* **web:** show the version, licences and credits in one about dialog ([11a2210](https://github.com/oliverphardman/tawhiri-batch/commit/11a2210d282e2888699a2ef2d4b13677c714daf5))
* **web:** widen the range boxes for ascent, burst and descent ([575820b](https://github.com/oliverphardman/tawhiri-batch/commit/575820b7c8406ffe8f169a1f307bc14e426ff830))

## [2.22.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.21.0...v2.22.0) (2026-12-19)


### Features

* **infra:** serve the API from the site's hostname ([b0a7818](https://github.com/oliverphardman/tawhiri-batch/commit/b0a78186c928e13b64c294749d326e177472f6e0))

## [2.21.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.20.0...v2.21.0) (2026-12-19)


### Features

* **web:** make the busy run button look disabled with a stronger shimmer ([cf2248e](https://github.com/oliverphardman/tawhiri-batch/commit/cf2248eb8d5066bb1b960c83651370520d424164))

## [2.20.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.19.0...v2.20.0) (2026-12-19)


### Features

* **web:** link to the source on GitHub in place of collapsing the panel ([7ed4956](https://github.com/oliverphardman/tawhiri-batch/commit/7ed495657a2056e43fa5fad8208da9b0263371cf))
* **web:** step through the flight list with the up and down keys ([790c9cd](https://github.com/oliverphardman/tawhiri-batch/commit/790c9cd688a8a1b16aa078825b86ad4caf5fc97b))

## [2.19.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.18.0...v2.19.0) (2026-12-19)


### Features

* **web:** outline the fields that fail validation until they change ([2c002c9](https://github.com/oliverphardman/tawhiri-batch/commit/2c002c9e01d92a829ea20242b34f74a7185cbe89))


### Fixes

* **web:** stop the toast region flashing a scrollbar ([c24d76f](https://github.com/oliverphardman/tawhiri-batch/commit/c24d76f22106bb0060962782eef4f69c4c95a559))

## [2.18.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.17.0...v2.18.0) (2026-12-19)


### Features

* **web:** choose how often and for how long to predict in simple mode ([cbbe95f](https://github.com/oliverphardman/tawhiri-batch/commit/cbbe95fe89884e956d1df731a8a1b7f74357123f))
* **web:** show vertical and horizontal speed while a flight plays ([88750a3](https://github.com/oliverphardman/tawhiri-batch/commit/88750a3da7895474946303d1bd17b61ee88292de))


### Fixes

* **web:** do nothing when running a prediction that is already shown ([2e118cc](https://github.com/oliverphardman/tawhiri-batch/commit/2e118cc6c8d0a9cc52a38705eb83e0ca7cd56f34))
* **web:** stop the toast region flashing a scrollbar ([df61fc5](https://github.com/oliverphardman/tawhiri-batch/commit/df61fc5d5deb927233d6bf1296f96aaeadd3ee12))

## [2.17.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.16.0...v2.17.0) (2026-12-19)


### Features

* **web:** add a parachute descent rate to the flight calculator ([125d59b](https://github.com/oliverphardman/tawhiri-batch/commit/125d59b5fdc1f78a8bce302429f310bb3025d6b8))

## [2.16.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.15.1...v2.16.0) (2026-12-19)


### Features

* remove crappy hints ([c005d7d](https://github.com/oliverphardman/tawhiri-batch/commit/c005d7dc6b9476f39abced459c78f3c6222847f3))


### Fixes

* restore plan-ranges ([7cde6da](https://github.com/oliverphardman/tawhiri-batch/commit/7cde6dacb7e51950cee25bbd1ea90fa25208b55d))

## [2.15.1](https://github.com/oliverphardman/tawhiri-batch/compare/v2.15.0...v2.15.1) (2026-12-19)

### Performance

- **infra:** run the API and downloader on arm64 ([#45](https://github.com/oliverphardman/tawhiri-batch/issues/45)) ([4e0a6df](https://github.com/oliverphardman/tawhiri-batch/commit/4e0a6df582e2aabd5de0e1098b28b50aea549087))

## [2.15.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.14.1...v2.15.0) (2026-12-18)

### Features

- **api:** add proximity to airports, water, military bases and tall buildings ([#43](https://github.com/oliverphardman/tawhiri-batch/issues/43)) ([57fbcd5](https://github.com/oliverphardman/tawhiri-batch/commit/57fbcd52f5304d524b0fe9f9f87fc9f591755e52))

## [2.14.1](https://github.com/oliverphardman/tawhiri-batch/compare/v2.14.0...v2.14.1) (2026-12-18)

### Fixes

- **web:** move the timeline with the panel as it resizes ([#41](https://github.com/oliverphardman/tawhiri-batch/issues/41)) ([29a3be6](https://github.com/oliverphardman/tawhiri-batch/commit/29a3be63b6558d8c6ebadf35d64b2b20b6883d55))

## [2.14.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.13.0...v2.14.0) (2026-12-18)

### Features

- test rules at each point of the flight, with stage as a condition ([#39](https://github.com/oliverphardman/tawhiri-batch/issues/39)) ([314c9ab](https://github.com/oliverphardman/tawhiri-batch/commit/314c9abf9b991049f618d3d3c2b74bbd5760e852))

## [2.13.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.12.2...v2.13.0) (2026-12-18)

### Features

- **web:** list when, where and how often as limits among the conditions ([#37](https://github.com/oliverphardman/tawhiri-batch/issues/37)) ([74ff9fe](https://github.com/oliverphardman/tawhiri-batch/commit/74ff9fe6cd7f78b3295042f7d566f4debaeb09f8))

### Fixes

- **web:** draw a flight only when its result first appears ([#35](https://github.com/oliverphardman/tawhiri-batch/issues/35)) ([2e21ec7](https://github.com/oliverphardman/tawhiri-batch/commit/2e21ec78446bf218008a1e02f2e54520c849631e))

## [2.12.2](https://github.com/oliverphardman/tawhiri-batch/compare/v2.12.1...v2.12.2) (2026-12-18)

### Fixes

- **infra:** forward preflight headers to the API ([#34](https://github.com/oliverphardman/tawhiri-batch/issues/34)) ([363b27c](https://github.com/oliverphardman/tawhiri-batch/commit/363b27cd17c51228be4f65931c34d5ac3e48913f))

## [2.12.1](https://github.com/oliverphardman/tawhiri-batch/compare/v2.12.0...v2.12.1) (2026-12-18)

### Fixes

- answer CORS preflight, join conditions with or, compare positions by direction and pick them on the map ([#32](https://github.com/oliverphardman/tawhiri-batch/issues/32)) ([22745de](https://github.com/oliverphardman/tawhiri-batch/commit/22745de5e32b93d9d337030d05eff555eecf1768))

## [2.12.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.11.1...v2.12.0) (2026-12-18)

### Features

- flight plan finder with async plans, flight sets and exports ([#30](https://github.com/oliverphardman/tawhiri-batch/issues/30)) ([cebf517](https://github.com/oliverphardman/tawhiri-batch/commit/cebf51767ce6d35db618b564b3d601392217e909))

## [2.11.1](https://github.com/oliverphardman/tawhiri-batch/compare/v2.11.0...v2.11.1) (2026-12-17)

### Fixes

- **web:** colour alternate launch paths and fade them when deselected ([0e53b02](https://github.com/oliverphardman/tawhiri-batch/commit/0e53b025258945b7042f916964de082ceb0f3e59))

## [2.11.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.10.0...v2.11.0) (2026-12-17)

### Features

- **web:** move save and export to the timeline and use a link icon for copying the link ([4edb5e1](https://github.com/oliverphardman/tawhiri-batch/commit/4edb5e14f8eabfcb8f6d9ebd3c9154f24f56a601))
- **web:** show prediction failures as dismissible errors and keep the run button text ([#26](https://github.com/oliverphardman/tawhiri-batch/issues/26)) ([eaf45c6](https://github.com/oliverphardman/tawhiri-batch/commit/eaf45c686febbf308d3cfc600dd5f2bdecb742b5))

## [2.10.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.9.0...v2.10.0) (2026-12-17)

### Features

- **web:** shimmer the run button and keep the timeline while predicting ([#21](https://github.com/oliverphardman/tawhiri-batch/issues/21)) ([bda6012](https://github.com/oliverphardman/tawhiri-batch/commit/bda6012ad83ca7e895d19ca1fee2ea79a715bd82))

## [2.9.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.8.0...v2.9.0) (2026-12-17)

### Features

- **web:** add Open Graph, JSON-LD, meta tags and a web manifest ([e3aa79a](https://github.com/oliverphardman/tawhiri-batch/commit/e3aa79a27e04d80337e7fa46b909902ae022d0b1))
- **web:** animate toasts in and out ([8b8be8a](https://github.com/oliverphardman/tawhiri-batch/commit/8b8be8acda986ae6ee84cfc2345af264d1ee3370))

### Fixes

- **web:** keep toasts clear of the map controls ([4f1b51e](https://github.com/oliverphardman/tawhiri-batch/commit/4f1b51ea8cabf8088f46e84a9ebddea82f7e766c))

## [2.8.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.7.2...v2.8.0) (2026-12-17)

### Features

- **web:** show warnings and notices as toasts ([d1e1c1b](https://github.com/oliverphardman/tawhiri-batch/commit/d1e1c1b68f4e8c560fef9c5cf50108e68436af4b))

## [2.7.2](https://github.com/oliverphardman/tawhiri-batch/compare/v2.7.1...v2.7.2) (2026-12-17)

### Fixes

- **web:** let the last provider be unchecked ([3a01477](https://github.com/oliverphardman/tawhiri-batch/commit/3a014779548a15f5439c8862afc092e770ba31ec))

## [2.7.1](https://github.com/oliverphardman/tawhiri-batch/compare/v2.7.0...v2.7.1) (2026-12-16)

### Fixes

- **web:** set the form headings in plain sentence case ([36effde](https://github.com/oliverphardman/tawhiri-batch/commit/36effdec3bf3938cc49d9a9be1210a9995b8acec))

## [2.7.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.6.0...v2.7.0) (2026-12-16)

### Features

- **api:** cache predictions made from named dataset versions ([3ad9f75](https://github.com/oliverphardman/tawhiri-batch/commit/3ad9f7594b89d18984dda9fd157634ec1498c709))
- **web:** ask for the latest dataset versions by name ([2626e8e](https://github.com/oliverphardman/tawhiri-batch/commit/2626e8e3cbfb7f02abf0b41200f783f3db289a81))
- **web:** prefetch predictions while values are changed ([554097a](https://github.com/oliverphardman/tawhiri-batch/commit/554097a103a96b1572436f7398739d56d503da72))
- **web:** replace the save, share and export buttons with icons ([96954fe](https://github.com/oliverphardman/tawhiri-batch/commit/96954fe1ab6baac0c902ed072934632a0895c972))
- **web:** show a path's launch time on hover ([d690924](https://github.com/oliverphardman/tawhiri-batch/commit/d69092440274b3eb670c6c10466ce94121ab88a1))

### Fixes

- **web:** keep the launch site fixed while a prediction is shown ([bcd5b27](https://github.com/oliverphardman/tawhiri-batch/commit/bcd5b277f20b1d0dc3012a3c011a90b7f37d0a62))

## [2.6.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.5.1...v2.6.0) (2026-12-16)

### Features

- **web:** dock the panel to the left and the timeline to the bottom ([2611437](https://github.com/oliverphardman/tawhiri-batch/commit/2611437915d56cce5c9b614666aac20e71540bb9))
- **web:** move the available forecasts behind an info button ([f0aa9af](https://github.com/oliverphardman/tawhiri-batch/commit/f0aa9afd50b2d32fd0ea758134a9b067eca41048))
- **web:** predict providers combined or individually ([757677b](https://github.com/oliverphardman/tawhiri-batch/commit/757677bdcae4a4ceedc8aca5a52c0e3150410dc6))
- **web:** remove the pointer position readout ([7d9718e](https://github.com/oliverphardman/tawhiri-batch/commit/7d9718e7863ef8516c3e256978fe8aa83022fec9))
- **web:** set the launch site by clicking the map ([4d5a262](https://github.com/oliverphardman/tawhiri-batch/commit/4d5a262968c9c5c2e1bb497e7808a6f2a4841df4))

## [2.5.1](https://github.com/oliverphardman/tawhiri-batch/compare/v2.5.0...v2.5.1) (2026-12-16)

### Fixes

- **web:** correct the Cirencester launch site ([b2cb7a1](https://github.com/oliverphardman/tawhiri-batch/commit/b2cb7a12f8496e12b4a776de22a728d6f9ef5b9b))

## [2.5.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.4.0...v2.5.0) (2026-12-16)

### Features

- **web:** tidy the interface and show times in a chosen zone ([37a1f54](https://github.com/oliverphardman/tawhiri-batch/commit/37a1f54f0a37046b86faba004cefa1218fc5fa6e))

## [2.4.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.3.0...v2.4.0) (2026-12-16)

### Features

- **infra:** send CloudFront access logs to CloudWatch ([7ce0f38](https://github.com/oliverphardman/tawhiri-batch/commit/7ce0f38958be4fbbd0c4842b8d4fab06578b9f80))
- **web:** add a flight timeline, saved flights and provider choice ([9a05998](https://github.com/oliverphardman/tawhiri-batch/commit/9a05998b8fcad717bd57877a2a2fb5ee10ccb543))

## [2.3.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.2.0...v2.3.0) (2026-12-16)

### Features

- **infra:** host the web client on S3 behind CloudFront ([1a05c32](https://github.com/oliverphardman/tawhiri-batch/commit/1a05c32bd9b7fa6c00e04673c259fea8ef75c972))
- **web:** add a map client for the v2 API ([b13e73c](https://github.com/oliverphardman/tawhiri-batch/commit/b13e73ccf0c3aad2b8f4fb2b33cccff3e2b9e1c4))

### Fixes

- **ci:** stop tagging ECR images latest ([#4](https://github.com/oliverphardman/tawhiri-batch/issues/4)) ([ed4d60a](https://github.com/oliverphardman/tawhiri-batch/commit/ed4d60ac7404037e4e6136d71e9d2e6268bb2ef8))
- **infra:** let browsers call the API from other sites ([d46a4b0](https://github.com/oliverphardman/tawhiri-batch/commit/d46a4b0482e216782b926dea8d6fa896263bf3a0))

## [2.2.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.1.0...v2.2.0) (2026-12-16)

### Features

- **api:** read tiled forecasts and elevation from a directory or S3 ([545930e](https://github.com/oliverphardman/tawhiri-batch/commit/545930ed24705ddae739a9519639322d14a573de))
- **infra:** serve the API from Lambda and ingest on scheduled Fargate ([3536a76](https://github.com/oliverphardman/tawhiri-batch/commit/3536a764612898afad7be188e5be6f07d2e56b01))

### Fixes

- **infra:** stop replacing the ECS tasks on every apply ([8bf905d](https://github.com/oliverphardman/tawhiri-batch/commit/8bf905dbbbf2ff88c41f2804e8c1848c6b082d97))

## [2.1.0](https://github.com/oliverphardman/tawhiri-batch/compare/v2.0.0...v2.1.0) (2026-12-16)

### Features

- **api:** download missing elevation data from the ingest daemon ([364163c](https://github.com/oliverphardman/tawhiri-batch/commit/364163c477bebdc76532aaff8efd04420bb25304))
- **infra:** host the API on AWS ([9fe12ca](https://github.com/oliverphardman/tawhiri-batch/commit/9fe12ca3c9c0283bae9c234b45feee8935b4750a))

## Changelog

All notable changes to this project are documented here. This file is generated by [release-please](https://github.com/googleapis/release-please) from [Conventional Commits](https://www.conventionalcommits.org); do not edit it by hand.
