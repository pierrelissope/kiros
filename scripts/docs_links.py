"""Link to repository files that are outside the published documentation."""

import re
from pathlib import Path
from urllib.parse import unquote, urlsplit

MARKDOWN_LINK = re.compile(r"(?<!!)(\]\()(\.\./[^)\s]+)(\))")


def on_page_markdown(markdown, page, config, **kwargs):
    docs_dir = Path(config.docs_dir)
    repository = docs_dir.parent

    def link(match):
        target = urlsplit(match[2])
        source = Path(page.file.abs_src_path).parent
        file_path = (source / unquote(target.path)).resolve()
        if (
            file_path.is_relative_to(docs_dir)
            or not file_path.is_relative_to(repository)
            or not file_path.exists()
        ):
            return match[0]
        kind = "tree" if file_path.is_dir() else "blob"
        url = f"{config.repo_url}/{kind}/main/{file_path.relative_to(repository).as_posix()}"
        if target.fragment:
            url += "#" + target.fragment
        return f"{match[1]}{url}{match[3]}"

    return MARKDOWN_LINK.sub(link, markdown)
