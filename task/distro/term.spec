# term's rpm, built by task/distro/fedora.sh from a release payload already unpacked in %{_sourcedir}/term.
# version and summary are defined on the rpmbuild line. The payload is the release as built: nothing is
# compiled here, so nothing is stripped, no debug package is split off, and no dependency is guessed from its files.
%global debug_package %{nil}
%global __os_install_post %{nil}
%global __strip /bin/true

Name:           term
Version:        %{version}
Release:        1
Summary:        %{summary}
License:        Apache-2.0
URL:            https://term.surf
AutoReqProv:    no

%description
The term command: the compiler, the package manager, the test runner and the
language server of the Term language, compiled to a standalone native binary.

%install
mkdir -p %{buildroot}/usr/lib %{buildroot}/usr/bin
cp -a %{_sourcedir}/term %{buildroot}/usr/lib/term
if [ -x %{buildroot}/usr/lib/term/call/term ]; then
  ln -s ../lib/term/call/term %{buildroot}/usr/bin/term
else
  ln -s ../lib/term/bin/term %{buildroot}/usr/bin/term
fi

%files
/usr/lib/term
/usr/bin/term
