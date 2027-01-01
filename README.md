# swathapp.org

The website for Swath, a free Mac video editor. It is plain HTML and CSS, served by GitHub Pages at <https://swathapp.org>.

The pages are written in `docs/` of the private Swath app repo. Its `scripts/publish-site.sh` copies them here and pushes to `main`, keeping the tooling in this repo. Edit the pages there, not here, or the next publish overwrites your change. The tooling here (this README, `package.json`, `scripts/`, `.github/`) is edited in this repo.

## Change the site

1. Edit the pages in the Swath app repo's `docs/` and merge them there. To test them here first, copy them into a branch of this repo.
2. Run the checks:

   ```sh
   npm ci
   npm run build   # copies the published files into _site/
   npm run lint    # HTML and CSS linters, then scripts/check-site.mjs on _site/
   ```

3. Run `scripts/publish-site.sh` in the Swath app repo. It pushes straight to `main` under the repo admin's bypass, and the same checks run on that push. If the checks fail, nothing deploys; if only the last step fails, the live site does not yet match the push.
4. The push to `main` deploys the site. The deploy job then checks that the live site serves the new files.

Only committed web files are published: pages, CSS, images, MP4 and WebM video, XML, text and `CNAME`. To use a new kind of file, add its extension in `scripts/build-site.mjs`. The check fails if a page links to a file that isn't published.

`style.css` starts with the stylesheet shared by bushelapp.org, corralapp.org and swathapp.org, including the colour palette. Keep that part identical across the three sites.

`CNAME` holds the domain. `npm run check` fails if it changes.

## How deploys work

`.github/workflows/site.yml` builds `_site/`, checks it, and deploys that same folder. This needs Pages to deploy from GitHub Actions: in Settings › Pages, set Source to "GitHub Actions".

To redeploy without a change, run the Site workflow by hand on `main`.

## Roll back

* **A bad change:** revert its commit on `main`. The revert deploys like any other change.
* **The deploy workflow itself is broken:** switch Pages back to deploying from the branch, then start a build:

  ```sh
  gh api -X PUT repos/stephenbrannen/swath-app/pages -f build_type=legacy -f 'source[branch]=main' -f 'source[path]=/'
  gh api -X POST repos/stephenbrannen/swath-app/pages/builds
  ```
